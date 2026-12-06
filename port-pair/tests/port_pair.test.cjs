// Headless check of the Port Pair mechanism on four local origins:
//   :8100 the switchboard (this repo's root, so ../../gpu-bridge/web/relay.js resolves)
//   :8101 a fake claude.ai   :8102 a fake gemini.google.com (Trusted Types enforced)   :8103 an origin that is not allowed
// Two unrelated tabs each run pair.js, each opens its own switchboard popup, the popups meet in the SharedWorker,
// and the tabs end up holding the two ends of one MessageChannel. Then: chat, a refused origin, the popups closed
// (the channel must survive), and an automatic four-hop relay through both fake composers.
//
//   NODE_PATH=$(npm root -g) node port-pair/tests/port_pair.test.cjs
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const PAIR = fs.readFileSync(path.join(ROOT, "port-pair/web/pair.js"), "utf8")
  .replace("https://austegard.com/experiments/port-pair/web/switchboard.html", "http://localhost:8100/port-pair/web/switchboard.html");
if (!PAIR.includes("localhost:8100")) throw new Error("switchboard URL not found in pair.js");

const COOP = { "Cross-Origin-Opener-Policy": "same-origin-allow-popups" };
const FAKE_CLAUDE = `<!DOCTYPE html><html data-pp-site="claude.ai"><head><title>Fake Claude</title></head><body>
<div id="msgs"><div data-is-streaming="false"><div class="font-claude-response"><p>Hello from fake Claude. This is the opening reply.</p></div></div></div>
<fieldset><div class="ProseMirror" contenteditable="true"></div><button aria-label="Send message">Send</button></fieldset>
<script>
  const ed = document.querySelector(".ProseMirror");
  ed.addEventListener("paste", (e) => { e.preventDefault(); const p = document.createElement("p"); p.textContent = e.clipboardData.getData("text/plain"); ed.append(p); });
  window.prompts = []; let n = 0;
  document.querySelector("button").onclick = () => {
    const t = ed.innerText.trim(); if (!t) return; prompts.push(t); ed.textContent = ""; n++;
    const wrap = document.createElement("div"); wrap.dataset.isStreaming = "true";
    const r = document.createElement("div"); r.className = "font-claude-response"; wrap.append(r); msgs.append(wrap);
    const full = "Claude reply " + n + ": I read " + t.length + " chars beginning " + JSON.stringify(t.slice(0, 24)); let i = 0;
    const iv = setInterval(() => { i += 10; r.textContent = full.slice(0, i); if (i >= full.length) { clearInterval(iv); wrap.dataset.isStreaming = "false"; } }, 80);
  };
</script></body></html>`;
const FAKE_GEMINI = `<!DOCTYPE html><html data-pp-site="gemini.google.com"><head><title>Fake Gemini</title></head><body>
<div id="msgs"></div>
<rich-textarea><div class="ql-editor" contenteditable="true" role="textbox"></div></rich-textarea>
<button class="send-button" aria-label="Send message">Send</button>
<script>
  const ed = document.querySelector(".ql-editor");
  window.prompts = []; let n = 0;
  document.querySelector(".send-button").onclick = () => {
    const t = ed.innerText.trim(); if (!t) return; prompts.push(t); ed.textContent = ""; n++;
    const stop = document.createElement("button"); stop.setAttribute("aria-label", "Stop response"); document.body.append(stop);
    const mr = document.createElement("model-response"); const mc = document.createElement("message-content"); mr.append(mc); msgs.append(mr);
    const full = "Gemini reply " + n + ": got " + t.length + " chars beginning " + JSON.stringify(t.slice(0, 24)); let i = 0;
    setTimeout(() => { const iv = setInterval(() => { i += 10; mc.textContent = full.slice(0, i); if (i >= full.length) { clearInterval(iv); stop.remove(); } }, 80); }, 700);
  };
</script></body></html>`;
const EVIL = `<!DOCTYPE html><html><head><title>Not allowed</title></head><body>an origin the switchboard must refuse</body></html>`;

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css" };
function serve(port, handler) { return new Promise((ok) => { const s = http.createServer(handler); s.listen(port, () => ok(s)); }); }
function page(body, headers) { return (req, res) => { res.writeHead(200, { "Content-Type": "text/html", ...headers }); res.end(body); }; }

let failures = 0;
function check(name, cond, detail) { console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`); if (!cond) failures++; }

(async () => {
  const servers = await Promise.all([
    serve(8100, (req, res) => {
      const f = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
    }),
    serve(8101, page(FAKE_CLAUDE, COOP)),
    serve(8102, page(FAKE_GEMINI, { ...COOP, "Content-Security-Policy": "require-trusted-types-for 'script'" })),
    serve(8103, page(EVIL, COOP)),
  ]);
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const errors = [];
  ctx.on("page", (p) => {
    p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
    p.on("console", (m) => { if (m.type() === "error") errors.push(`${p.url()}: ${m.text()}`); });
  });
  try {
    const claude = await ctx.newPage(); await claude.goto("http://localhost:8101/");
    const gemini = await ctx.newPage(); await gemini.goto("http://localhost:8102/");
    const run = async (tab) => (await Promise.all([tab.waitForEvent("popup"), tab.evaluate(PAIR)]))[0];
    const popC = await run(claude);
    const popG = await run(gemini);
    const paired = (tab) => tab.waitForFunction(() => window.__portPair.state().peer, null, { timeout: 15000 }).then(() => true, () => false);
    check("claude tab paired", await paired(claude));
    check("gemini tab paired", await paired(gemini));
    check("claude sees Gemini", (await claude.evaluate(() => window.__portPair.state().peer)) === "Gemini");

    const flash = (tab, text) => tab.waitForFunction((t) => document.querySelector("#port-pair-host").shadowRoot.querySelector(".flash").textContent.includes(t), text, { timeout: 8000 }).then(() => true, () => false);
    await claude.evaluate(() => window.__portPair.say("hello gemini"));
    check("chat claude → gemini", await flash(gemini, "hello gemini"));

    const evil = await ctx.newPage(); await evil.goto("http://localhost:8103/");
    const popE = await run(evil);
    await evil.waitForTimeout(3500);
    check("disallowed origin never links", !(await evil.evaluate(() => window.__portPair.state().linked)));
    check("switchboard logged the refusal", (await popE.textContent("body")).includes("refused a hello from http://localhost:8103"));
    check("claude still paired with Gemini", (await claude.evaluate(() => window.__portPair.state().peer)) === "Gemini");
    await evil.close();

    await popC.close(); await popG.close();
    await claude.waitForTimeout(800);
    await gemini.evaluate(() => window.__portPair.say("still here after the switchboards closed"));
    check("channel survives closing both switchboards", await flash(claude, "still here after the switchboards closed"));

    await claude.evaluate(() => window.__portPair.setAuto(true, 3));
    await gemini.evaluate(() => window.__portPair.setAuto(true, 3));
    await claude.evaluate(() => window.__portPair.relayLast());
    const done = await claude.waitForFunction(() => window.prompts.length >= 2 && !window.__portPair.state().running, null, { timeout: 90000 }).then(() => true, () => false);
    await gemini.waitForFunction(() => !window.__portPair.state().running, null, { timeout: 10000 }).catch(() => {});
    const flat = (a) => a.map((t) => t.replace(/\s+/g, " "));
    const pc = flat(await claude.evaluate(() => window.prompts));
    const pg = flat(await gemini.evaluate(() => window.prompts));
    check("auto loop ran four hops (2 prompts each side)", done && pc.length === 2 && pg.length === 2, `claude ${pc.length}, gemini ${pg.length}`);
    check("gemini got Claude's opening reply", (pg[0] || "").startsWith("Claude said: Hello from fake Claude"), JSON.stringify((pg[0] || "").slice(0, 60)));
    check("claude got Gemini's reply", (pc[0] || "").startsWith("Gemini said:") && pc[0].includes("Gemini reply 1"), JSON.stringify((pc[0] || "").slice(0, 60)));
    check("gemini's second prompt is Claude's first reply", (pg[1] || "").includes("Claude reply 1"), JSON.stringify((pg[1] || "").slice(0, 60)));
    const logOf0 = (tab) => tab.evaluate(() => [...document.querySelector("#port-pair-host").shadowRoot.querySelectorAll(".log div")].map((d) => d.textContent).join("\n"));
    if (process.env.PP_DEBUG) { console.log("--- claude log\n" + await logOf0(claude)); console.log("--- gemini log\n" + await logOf0(gemini)); }
    const logOf = (tab) => tab.evaluate(() => document.querySelector("#port-pair-host").shadowRoot.querySelector(".log").textContent);
    check("claude inserted via paste", /via paste/.test(await logOf(claude)));
    check("gemini fell back to insertText", /via insertText/.test(await logOf(gemini)));
    const tt = errors.filter((e) => /Trusted/i.test(e));
    check("no Trusted Types violations", tt.length === 0, tt.join(" | "));
    const other = errors.filter((e) => !/Trusted/i.test(e) && !/favicon/.test(e));
    check("no other page errors", other.length === 0, other.slice(0, 5).join(" | "));
  } finally {
    await browser.close();
    servers.forEach((s) => s.close());
  }
  console.log(failures ? `${failures} FAILED` : "all passed");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
