// Runs one PHP script on the COBOL interpreter, either as a command-line script or as
// one web request. Used by the page, its worker and the node test runners. Each run
// gets a fresh wasm instance (and so fresh COBOL working storage) from one compiled
// module; what a web script keeps between requests lives in a "site" object.
(function (root) {
  "use strict";

  const ORIGIN = "http://localhost";
  const DOCROOT = "/var/www";
  const REQUEST = "/tmp/phpcob-request";
  const RESPONSE = "/tmp/phpcob-response";
  const SESSION = "/tmp/phpcob-session";
  const encode = (s) => new TextEncoder().encode(s);
  const decode = (b) => new TextDecoder().decode(b);

  function writeSite(FS, source, web) {
    FS.mkdirTree(DOCROOT);
    for (const [path, bytes] of web.files) {
      FS.mkdirTree(path.slice(0, path.lastIndexOf("/")));
      FS.writeFile(path, bytes);
    }
    FS.writeFile(`${DOCROOT}/index.php`, source);
    FS.writeFile(REQUEST, `PHPCOB_SESSION_FILE=${SESSION}\nPHPCOB_RESPONSE_FILE=${RESPONSE}\n${web.request}`);
    if (web.session) FS.writeFile(SESSION, web.session);
    FS.chdir(DOCROOT);
  }

  // What the run left behind: the response headers, the session and the script's files.
  function readSite(FS) {
    const read = (path) => {
      try {
        return FS.readFile(path);
      } catch (e) {
        return null;
      }
    };
    const files = [];
    let room = 1 << 20;
    const walk = (dir) => {
      for (const name of FS.readdir(dir)) {
        if (name === "." || name === "..") continue;
        const path = `${dir}/${name}`;
        const stat = FS.stat(path);
        if (FS.isDir(stat.mode)) walk(path);
        else if (path !== `${DOCROOT}/index.php` && stat.size <= room) {
          room -= stat.size;
          files.push([path, FS.readFile(path)]);
        }
      }
    };
    walk(DOCROOT);
    const response = read(RESPONSE);
    return { response: response ? decode(response) : "", session: read(SESSION), files };
  }

  function runPhp(createPhpcob, wasmModule, source, opts) {
    const out = [];
    const err = [];
    const limit = (opts && opts.maxOutput) || 2 * 1024 * 1024;
    const web = opts && opts.web;
    let truncated = false;
    const sink = (buf) => (c) => {
      if (c === null) return;
      if (buf.length < limit) buf.push(c & 0xff);
      else truncated = true;
    };
    let exitCode = 0;
    let failed;
    const failure = new Promise((_, reject) => (failed = reject));
    const Module = {
      // exit() must unwind to us: emscripten's node default would end the process
      quit: (status, toThrow) => {
        throw toThrow;
      },
      instantiateWasm(imports, done) {
        WebAssembly.instantiate(wasmModule, imports).then((instance) => done(instance, wasmModule), failed);
        return {};
      },
      preRun: [() => Module.FS.init(null, sink(out), sink(err))],
    };
    const t0 = Date.now();
    return Promise.race([createPhpcob(Module), failure]).then((m) => {
      if (web) writeSite(m.FS, source, web);
      else m.FS.writeFile("/main.php", source);
      try {
        exitCode = m._run_php();
      } catch (e) {
        if (e && e.name === "ExitStatus") {
          exitCode = e.status;
        } else if (e instanceof RangeError || /call stack|recursion/i.test(String(e && e.message))) {
          exitCode = 255;
          err.push(...encode("The script recursed too deeply for the browser's call stack."));
        } else {
          exitCode = 255;
          err.push(...encode("The interpreter crashed: " + String((e && e.message) || e)));
        }
      }
      return {
        stdout: Uint8Array.from(out),
        stderr: Uint8Array.from(err),
        exitCode,
        truncated,
        ms: Date.now() - t0,
        web: web ? readSite(m.FS) : null,
      };
    });
  }

  // ---- the web server around a script -------------------------------------------
  const newSite = () => ({ cookies: new Map(), session: null, files: [] });

  // The request as the interpreter reads it: CGI variables, a blank line, the body.
  function cgiRequest(site, req, userAgent) {
    const url = new URL(req.url, ORIGIN);
    const body = req.body || "";
    const env = {
      REQUEST_METHOD: req.method,
      REQUEST_URI: url.pathname + url.search,
      QUERY_STRING: url.search.slice(1),
      SCRIPT_NAME: "/index.php",
      PATH_INFO: url.pathname.replace(/^\/(index\.php)?/, ""),
      HTTP_HOST: "localhost",
      SERVER_NAME: "localhost",
      SERVER_PORT: "80",
      REMOTE_ADDR: "127.0.0.1",
      HTTP_USER_AGENT: userAgent || "",
      HTTP_COOKIE: [...site.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
    };
    if (req.method === "POST") {
      env.CONTENT_TYPE = "application/x-www-form-urlencoded";
      env.CONTENT_LENGTH = String(encode(body).length);
    }
    const lines = Object.entries(env)
      .filter(([, v]) => v !== "")
      .map(([k, v]) => `${k}=${String(v).replace(/[\r\n]+/g, " ")}`);
    return `${lines.join("\n")}\n\n${body}`;
  }

  function parseResponse(text) {
    const res = { status: 200, headers: [] };
    for (const line of text.split("\n")) {
      const status = /^Status:\s*(\d{3})/i.exec(line);
      const colon = line.indexOf(":");
      if (status) res.status = Number(status[1]);
      else if (colon > 0) res.headers.push([line.slice(0, colon).trim(), line.slice(colon + 1).trim()]);
    }
    return res;
  }

  function headerValue(res, name) {
    const found = res.headers.filter(([k]) => k.toLowerCase() === name.toLowerCase());
    return found.length ? found[found.length - 1][1] : null;
  }

  // Apply a response to the site's cookies; return the redirected request, if any.
  function receive(site, req, res) {
    for (const [name, value] of res.headers) {
      if (name.toLowerCase() !== "set-cookie") continue;
      const [pair, ...attrs] = value.split(";");
      const eq = pair.indexOf("=");
      if (eq < 1) continue;
      const key = pair.slice(0, eq).trim();
      const gone = attrs.some((a) => {
        const [k, v = ""] = a.split("=");
        const what = k.trim().toLowerCase();
        return (what === "max-age" && Number(v) <= 0) || (what === "expires" && Date.parse(v) <= Date.now());
      });
      if (gone) site.cookies.delete(key);
      else site.cookies.set(key, pair.slice(eq + 1).trim());
    }
    const location = headerValue(res, "location");
    if (!location || ![301, 302, 303, 307, 308].includes(res.status)) return null;
    let url;
    try {
      url = new URL(location, new URL(req.url, ORIGIN));
    } catch {
      return null; // not an address: show the response as it is
    }
    if (url.origin !== ORIGIN) return null;
    const keep = res.status === 307 || res.status === 308;
    return { method: keep ? req.method : "GET", url: url.pathname + url.search, body: keep ? req.body : "" };
  }

  const api = { runPhp, newSite, cgiRequest, parseResponse, headerValue, receive, ORIGIN };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== "undefined" ? self : this);
