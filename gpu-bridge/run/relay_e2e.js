// relay_e2e.js: relay.js and relay-frame.html in Chromium against a mock of the GitHub contents API (about 15 s).
//   NODE_PATH=$(npm root -g) node gpu-bridge/run/relay_e2e.js
// Every host name leads to a local HTTPS server, so nothing leaves the machine. (Playwright's request interception
// would be simpler, but it does not see the upload a page makes while it closes.)
"use strict";
const fs = require("fs"), path = require("path"), os = require("os"), https = require("https"), assert = require("assert");
const { execFileSync } = require("child_process"), { chromium } = require("playwright");
const WEB = path.join(__dirname, "..", "web"), HOME = "https://experiments.austegard.com";
const PAGE = `<!DOCTYPE html><title>t</title><script src="${HOME}/gpu-bridge/web/relay.js"></script><script>Relay.start({ page: "t", build: "b1" }); console.log("first line");</script>`;
const TYPES = { ".js": "text/javascript", ".html": "text/html", ".json": "application/json" };

const github = new Map();     // token -> { puts, answer }. Every test has a token of its own
function serve(req, res) {
  const reply = (status, type, body) => { res.writeHead(status, { "content-type": type, "access-control-allow-origin": "*", "access-control-allow-headers": "authorization,content-type,accept", "access-control-allow-methods": "GET,PUT" }); res.end(body); };
  if (req.headers.host !== "api.github.com") {
    const file = path.join(WEB, path.basename(req.url));
    if (HOME.endsWith(req.headers.host) && req.url.startsWith("/gpu-bridge/web/") && fs.existsSync(file)) return reply(200, TYPES[path.extname(file)], fs.readFileSync(file));
    return reply(200, "text/html", req.url === "/blank" ? "blank" : PAGE);
  }
  if (req.method === "OPTIONS") return reply(204, "text/plain");
  if (req.method === "GET") return reply(200, "application/json", '{"sha":"current"}');
  let text = "";
  req.on("data", (d) => { text += d; }).on("end", () => {
    const { puts, answer } = github.get(req.headers.authorization), body = JSON.parse(text), status = answer(puts.length);
    puts.push({ status, path: req.url, from: req.headers.origin, sha: body.sha, message: body.message,
      lines: Buffer.from(body.content, "base64").toString().trim().split("\n").map((l) => JSON.parse(l)) });
    reply(status, "application/json", JSON.stringify(status < 300 ? { content: { sha: "s" + puts.length } } : { message: "no" }));
  });
}

async function world(br, { token, answer = () => 201 } = {}) {
  const ctx = await br.newContext({ ignoreHTTPSErrors: true }), puts = [];
  github.set("Bearer " + token, { puts, answer });
  const page = await ctx.newPage();
  if (token) { await page.goto(HOME + "/blank"); await page.evaluate((t) => localStorage.setItem("gpubridge:token", t), token); }
  const badge = () => page.evaluate(() => document.querySelector("[role=status] span")?.textContent);
  const until = async (what, fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(50)) if (await fn()) return; assert.fail("timed out: " + what + " | badge: " + await badge().catch(() => "?")); };
  return { ctx, page, puts, badge, until };
}

const tests = {
  async "a page on austegard.com uploads through the frame, and never holds the token"(br) {
    const { page, puts, badge, until } = await world(br, { token: "frame" });
    await page.goto("https://austegard.com/fd?log=1");
    await until("upload", async () => (await badge())?.includes("sent"));
    assert.equal(puts[0].from, HOME);
    assert.match(puts[0].path, /^\/repos\/oaustegard\/gpu-bridge-comms\/contents\/logs\/t\/\d{4}-\d\d-\d\d\/\d{6}-Linux-\w+\.jsonl$/);
    assert.equal(puts[0].lines[0].url, "https://austegard.com/fd?log=1");
    assert.ok(puts[0].lines.some((l) => l.msg === "first line"));
    assert.equal(await page.evaluate(() => localStorage.getItem("gpubridge:token")), null);
    await page.evaluate(() => console.warn("second"));
    await until("second upload", () => puts.length === 2);
    assert.equal(puts[1].sha, "s1");
  },
  async "closing the page uploads what was logged since the last upload"(br) {
    const { ctx, page, puts, badge, until } = await world(br, { token: "closing" });
    await page.goto("https://austegard.com/fd?log=1");
    await until("upload", async () => (await badge())?.includes("sent"));
    await page.evaluate(() => console.log("last words"));
    await page.waitForTimeout(500);
    const twin = await ctx.newPage();
    await page.close();
    for (let i = 0; i < 60 && puts.length < 2; i++) await twin.waitForTimeout(50);
    assert.ok(puts.at(-1).lines.some((l) => l.msg === "last words"));
  },
  async "a refused token: the badge says so and links to the bridge page"(br) {
    const { page, badge, until } = await world(br, { token: "expired", answer: () => 401 });
    await page.goto("https://austegard.com/fd?log=1");
    await until("failure", async () => (await badge()) === "logging failed: HTTP 401, token refused");
    assert.equal(await page.locator("[data-renew]").getAttribute("href"), HOME + "/gpu-bridge/web/");
    assert.ok(await page.locator("[data-renew]").isVisible());
  },
  async "an upload that collides with another one is repeated with the current sha"(br) {
    const { page, puts, badge, until } = await world(br, { token: "collision", answer: (n) => (n === 0 ? 409 : 201) });
    await page.goto("https://austegard.com/fd?log=1");
    await until("upload", async () => (await badge())?.includes("sent"));
    assert.deepEqual(puts.map((p) => [p.status, p.sha]), [[409, undefined], [201, "current"]]);
  },
  async "without a token, and without ?log=1, nothing is uploaded"(br) {
    const { page, puts, badge, until } = await world(br);
    await page.goto("https://austegard.com/fd?log=1");
    await until("badge", async () => (await badge()) === "log not sent" && await page.evaluate(() => !Relay.active));
    await page.waitForTimeout(1500);
    const quiet = await world(br, { token: "quiet" });
    await quiet.page.goto("https://austegard.com/fd");
    await quiet.page.waitForTimeout(1500);
    assert.equal(await quiet.page.locator("iframe").count(), 0);
    assert.deepEqual([puts, quiet.puts], [[], []]);
  },
  async "without a token the log can be saved as a file, along with the one of a page closed before"(br) {
    const { ctx, page, puts, badge, until } = await world(br);
    await page.goto("https://austegard.com/fd?log=1");
    await until("badge", async () => (await badge()) === "log not sent");
    await page.evaluate(() => { console.log("before the crash"); });
    await page.waitForTimeout(1300);
    await page.close();
    const next = await ctx.newPage();
    await next.goto("https://austegard.com/fd?log=1");
    await next.locator("[data-save]").waitFor({ state: "visible" });
    const [file] = await Promise.all([next.waitForEvent("download"), next.locator("[data-save]").click()]);
    assert.match(file.suggestedFilename(), /^t-\d{4}-\d\d-\d\d-\d{6}-Linux-\w+\.txt$/);
    const lines = fs.readFileSync(await file.path(), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines.filter((l) => l.relay).length, 2);
    assert.ok(lines.some((l) => l.msg === "before the crash"));
    assert.equal(await next.locator("[role=status] span").textContent(), "log saved, with 1 earlier");
    assert.equal(puts.length, 0);
  },
  async "on a phone the log goes to the share sheet"(br) {
    const ctx = await br.newContext({ ignoreHTTPSErrors: true, hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }), page = await ctx.newPage();
    await page.addInitScript(() => { navigator.canShare = () => true; navigator.share = async ({ files }) => { window.shared = { name: files[0].name, text: await files[0].text() }; }; });
    await page.goto("https://austegard.com/fd?log=1");
    await page.locator("[data-save]").click();
    await page.waitForFunction(() => window.shared);
    const { name, text } = await page.evaluate(() => window.shared);
    assert.match(name, /\.txt$/); assert.match(text, /first line/);
  },
  async "a connected browser keeps nothing behind"(br) {
    const { page, badge, until } = await world(br, { token: "tidy" });
    await page.goto("https://austegard.com/fd?log=1");
    await until("upload", async () => (await badge())?.includes("sent"));
    assert.equal(await page.evaluate(() => localStorage.getItem("relay:kept")), null);
    assert.ok(!await page.locator("[data-save]").isVisible());
  },
  async "a page at the bridge's own address uploads directly"(br) {
    const { page, puts, badge, until } = await world(br, { token: "direct" });
    await page.goto(HOME + "/x?log=1");
    await until("upload", async () => (await badge())?.includes("sent"));
    assert.equal(await page.locator("iframe").count(), 0);
  },
  async "the frame ignores strangers and paths outside logs/"(br) {
    const { page, puts } = await world(br, { token: "strangers" });
    const ask = (origin, file) => page.goto(origin + "/blank").then(() => page.evaluate(async ([src, file]) => {
      const f = Object.assign(document.createElement("iframe"), { src, referrerPolicy: "origin" });
      document.body.append(f);
      await new Promise((ok) => { f.onload = ok; });
      f.contentWindow.postMessage({ relay: "log", path: file, message: "m", body: "{}", count: 1, upload: true }, "*");
      await new Promise((ok) => setTimeout(ok, 700));
    }, [HOME + "/gpu-bridge/web/relay-frame.html", file]));
    await ask("https://austegard.com.example.org", "logs/t/2026-12-22/1-a.jsonl");
    await ask("https://austegard.com", "jobs/x.json");
    await ask("https://austegard.com", "logs/../jobs/2026-12-22/a.jsonl");
    assert.equal(puts.length, 0);
    await ask("https://austegard.com", "logs/t/2026-12-22/1-a.jsonl");
    assert.equal(puts.length, 1);
  },
};

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "relay-")), file = (n) => path.join(dir, n);
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", file("k.pem"), "-out", file("c.pem"), "-days", "2", "-subj", "/CN=localhost"], { stdio: "ignore" });
  const server = https.createServer({ key: fs.readFileSync(file("k.pem")), cert: fs.readFileSync(file("c.pem")) }, serve);
  fs.rmSync(dir, { recursive: true });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const br = await chromium.launch({ args: ["--proxy-server=direct://", "--proxy-bypass-list=*", "--ignore-certificate-errors", `--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`] });
  let bad = 0;
  await Promise.all(Object.entries(tests).map(async ([name, fn]) => {
    try { await fn(br); console.log("ok   " + name); } catch (e) { bad++; console.log("FAIL " + name + "\n     " + e.message.split("\n").slice(0, 6).join("\n     ")); }
  }));
  await br.close();
  process.exit(bad ? 1 : 0);
})();
