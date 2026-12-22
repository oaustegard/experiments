#!/usr/bin/env node
// Send a list of web requests to one script on the wasm build, the way the page does:
// cookies, session and files carry over, and redirects are followed.
// usage: node run_web.js <dir with phpcob.js, phpcob.wasm, phprun.js> <script.php> <requests.json>
// prints a JSON list, one entry per response: {status, body, headers, err}
"use strict";
const fs = require("fs");
const path = require("path");

const [dir, script, requestsFile] = process.argv.slice(2);
const createPhpcob = require(path.resolve(dir, "phpcob.js"));
const { runPhp, newSite, cgiRequest, parseResponse, receive } = require(path.resolve(dir, "phprun.js"));
const wasm = new WebAssembly.Module(fs.readFileSync(path.resolve(dir, "phpcob.wasm")));
const source = fs.readFileSync(script);

(async () => {
  const site = newSite();
  const seen = [];
  for (let req of JSON.parse(fs.readFileSync(requestsFile, "utf8"))) {
    for (let hop = 0; req && hop < 10; hop++) {
      const request = cgiRequest(site, req, "check");
      const r = await runPhp(createPhpcob, wasm, source, { web: { request, session: site.session, files: site.files } });
      site.session = r.web.session;
      site.files = r.web.files;
      const res = parseResponse(r.web.response);
      const text = (b) => Buffer.from(b).toString("utf8");
      seen.push({ request: `${req.method} ${req.url}`, status: res.status, body: text(r.stdout), headers: res.headers,
        err: text(r.stderr), ms: r.ms });
      req = receive(site, req, res);
    }
  }
  process.stdout.write(JSON.stringify(seen));
})();
