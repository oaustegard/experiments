// End-to-end test: loads the extension into Chromium (Playwright) and serves three local
// HTTPS sites, each restricted to one TLS key-exchange group:
//   A  https://localhost:8443   X25519MLKEM768 (post-quantum)
//   B  https://127.0.0.1:8444   X25519 (classical)
//   C  https://127.0.0.1:8445   X25519MLKEM768, framed by A as a cross-site iframe
// Run: node test/e2e.mjs   (needs Node built against OpenSSL >= 3.5 for ML-KEM, and openssl on PATH)
import https from "node:https";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const here = path.dirname(fileURLToPath(import.meta.url));
const extDir = path.resolve(here, "../extension");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pq-guard-e2e-"));
execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes",
  "-keyout", `${tmp}/key.pem`, "-out", `${tmp}/cert.pem`, "-days", "2", "-subj", "/CN=localhost",
  "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"], { stdio: "ignore" });
const key = fs.readFileSync(`${tmp}/key.pem`);
const cert = fs.readFileSync(`${tmp}/cert.pem`);

const hits = []; // { server, method, path, cookie }
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>';
const routes = {
  A: (req, res) => {
    if (req.url.split("?")[0] === "/") return res.writeHead(302, { location: "/home" }).end();
    if (req.url.startsWith("/pixel")) return res.writeHead(200, { "content-type": "image/svg+xml" }).end(svg);
    res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html><title>A home</title>
      <img id="same" src="/pixel.svg"><img id="classical" src="https://127.0.0.1:8444/pixel.svg">
      <iframe id="fb" src="https://127.0.0.1:8444/frame"></iframe><iframe id="fc" src="https://127.0.0.1:8445/frame"></iframe>`);
  },
  B: (req, res) => {
    if (req.url.startsWith("/pixel")) return res.writeHead(200, { "content-type": "image/svg+xml" }).end(svg);
    res.writeHead(200, { "content-type": "text/html", "set-cookie": "sid=secret; Secure; SameSite=None" })
      .end("<!doctype html><title>B secret</title><h1>classical</h1>");
  },
  C: (req, res) => {
    res.writeHead(200, { "content-type": "text/html" })
      .end('<!doctype html><title>C frame</title><img src="https://127.0.0.1:8444/pixel-from-oopif.svg">');
  },
};
const servers = [["A", 8443, "X25519MLKEM768"], ["B", 8444, "X25519"], ["C", 8445, "X25519MLKEM768"]].map(([name, port, curve]) =>
  https.createServer({ key, cert, ecdhCurve: curve }, (req, res) => {
    hits.push({ server: name, method: req.method, path: req.url, cookie: req.headers.cookie || "" });
    routes[name](req, res);
  }).listen(port));

const results = [];
function check(name, ok, detail = "") {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}
const got = (server, prefix, method = "GET") => hits.filter((h) => h.server === server && h.method === method && h.path.startsWith(prefix));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ctx = await chromium.launchPersistentContext(path.join(tmp, "profile"), {
  channel: "chromium",
  headless: true,
  args: ["--ignore-certificate-errors", `--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
});
try {
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent("serviceworker");
  const extId = new URL(sw.url()).host;
  const setSettings = (patch) => sw.evaluate((p) => chrome.storage.local.set(p), patch);
  await setSettings({ exemptLocal: false }); // the test servers are on localhost
  if (process.env.DUMP) await sw.evaluate(() => { self.PQ_DEBUG = true; });
  await sleep(200);

  const page = await ctx.newPage();

  // 1. A post-quantum page loads; its classical image and iframe are blocked.
  await page.goto("https://localhost:8443/", { waitUntil: "load", timeout: 10000 });
  await sleep(300);
  check("PQ page loads through a redirect", page.url() === "https://localhost:8443/home", page.url());
  const imgs = await page.evaluate(() => [document.getElementById("same").naturalWidth, document.getElementById("classical").naturalWidth]);
  check("same-origin image on the PQ page loads", imgs[0] > 0);
  check("classical image is blocked", imgs[1] === 0 && got("B", "/pixel.svg").length === 0);
  check("classical iframe is blocked", got("B", "/frame").length === 0);
  check("PQ cross-site iframe loads", got("C", "/frame").length === 1);
  check("classical image inside the cross-site iframe is blocked", got("B", "/pixel-from-oopif").length === 0,
    `${got("B", "/pixel-from-oopif").length} request(s) reached B`);
  check("B was only probed, with HEAD", got("B", "/?pq-guard-probe", "HEAD").length >= 1 && hits.filter((h) => h.server === "B" && h.method !== "HEAD").length === 0);

  // 2. A classical top-level page is replaced by the block page before any request is sent.
  await page.goto("https://127.0.0.1:8444/secret").catch(() => {});
  await page.waitForURL(/blocked\.html/, { timeout: 5000 }).catch(() => {});
  check("classical page shows the block page", page.url().startsWith(`chrome-extension://${extId}/blocked.html`), page.url().slice(0, 80));
  check("the classical server never saw the page request", got("B", "/secret").length === 0);
  const reason = await page.textContent("#reason").catch(() => "");
  check("block page states the reason", /Classical key exchange \(X25519\)/.test(reason), reason);

  // 3. "Allow this site and reload" stores the exception and loads the real page.
  await page.click("#allow");
  await page.waitForURL("https://127.0.0.1:8444/secret", { timeout: 5000 }).catch(() => {});
  check("allowing reloads the original address", page.url() === "https://127.0.0.1:8444/secret", page.url().slice(0, 80));
  check("the page request now reaches the server", got("B", "/secret").length === 1);
  const { allow } = await sw.evaluate(() => chrome.storage.local.get("allow"));
  check("the exception is stored under the main site's hostname", Object.keys(allow).join() === "127.0.0.1", JSON.stringify(allow));

  // 4. Removing the exception blocks again; the probe never carries the site's cookie.
  await sw.evaluate(() => chrome.storage.local.set({ allow: {} }));
  await page.evaluate(() => 0);
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await popup.click("#recheck"); // drop cached verdicts, so the next visit probes again
  await popup.close();
  const before = got("B", "/?pq-guard-probe", "HEAD").length;
  await page.goto("https://127.0.0.1:8444/secret").catch(() => {});
  await page.waitForURL(/blocked\.html/, { timeout: 5000 }).catch(() => {});
  check("removing the exception blocks the site again", page.url().includes("blocked.html"));
  const probes = got("B", "/?pq-guard-probe", "HEAD");
  check("the new probe was sent without cookies", probes.length > before && probes.every((h) => h.cookie === ""),
    probes.map((h) => JSON.stringify(h.cookie)).join(","));

  // 5. Certificate mode blocks the PQ-key-exchange site, whose certificate is ECDSA.
  await setSettings({ mode: "cert" });
  await sleep(200);
  await page.goto("https://localhost:8443/home").catch(() => {});
  await page.waitForURL(/blocked\.html/, { timeout: 5000 }).catch(() => {});
  const reason2 = await page.textContent("#reason").catch(() => "");
  check("cert mode blocks an ECDSA certificate", /Classical certificate signature \(ecdsa_secp256r1_sha256\)/.test(reason2), reason2);
  await setSettings({ mode: "kex" });

  // 6. A tab on a chrome:// page cannot be attached, so its first navigation is checked
  //    after it commits and the tab is sent to the block page.
  await sw.evaluate(() => chrome.storage.session.set({ verdicts: {} }));
  await page.goto("chrome://version").catch(() => {});
  await page.goto("https://127.0.0.1:8444/secret?from-chrome-page").catch(() => {});
  await page.waitForURL(/blocked\.html/, { timeout: 8000 }).catch(() => {});
  check("navigating away from a chrome:// page still ends on the block page", page.url().includes("blocked.html"), page.url().slice(0, 80));
  console.log(`      (the request ${got("B", "/secret?from-chrome-page").length ? "reached" : "did not reach"} the server first)`);

  // 7. A tab showing an extension page can be attached, so its next navigation is held
  //    before the request is sent.
  await sw.evaluate(() => chrome.storage.session.set({ verdicts: {} }));
  const fresh = await ctx.newPage();
  await fresh.goto(`chrome-extension://${extId}/blocked.html`);
  await fresh.goto("https://127.0.0.1:8444/secret?from-extension-page").catch(() => {});
  await fresh.waitForURL(/blocked\.html\?/, { timeout: 8000 }).catch(() => {});
  check("navigating away from an extension page is blocked before the request",
    fresh.url().includes("blocked.html?") && got("B", "/secret?from-extension-page").length === 0);
  await fresh.close();

  // 8. Turning protection off detaches and lets everything through.
  await setSettings({ enabled: false });
  await sleep(300);
  await page.goto("https://127.0.0.1:8444/secret?off").catch(() => {});
  check("with protection off the classical page loads", page.url() === "https://127.0.0.1:8444/secret?off", page.url().slice(0, 80));

  await sleep(700);
  const log = await sw.evaluate(() => chrome.storage.session.get("log"));
  if (process.env.DUMP) console.log((log.log || []).map((l) => JSON.stringify(l)).join("\n"));
  const errors = (log.log || []).filter((l) => l.kind === "error");
  check("no errors in the extension's log", errors.length === 0, JSON.stringify(errors).slice(0, 300));
} catch (e) {
  results.push(false);
  console.log("ERROR", e.message.split("\n")[0]);
} finally {
  if (process.env.DUMP) {
    const [w] = ctx.serviceWorkers();
    const l = w ? await w.evaluate(() => chrome.storage.session.get("log")).catch(() => ({})) : {};
    console.log("--- extension log\n" + (l.log || []).map((x) => JSON.stringify(x)).join("\n"));
    console.log("--- server hits\n" + hits.map((h) => `${h.server} ${h.method} ${h.path}`).join("\n"));
  }
  await ctx.close();
  servers.forEach((s) => s.close());
}
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
