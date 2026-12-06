// Headless check of Port Pair on local origins:
//   :8100 the switchboard (this repo's root, so ../../gpu-bridge/web/relay.js resolves)
//   :8101 a stand-in claude.ai: /code/session_test imitates Claude Code on the web (a React fiber on the transcript
//         host carries the entries), / imitates the claude.ai chat page
//   :8102 a stand-in gemini.google.com (its composer markup copied from the live page, Trusted Types enforced)
//   :8103 an origin the switchboard must refuse
// Flow: pair the two tabs, refuse :8103, close both switchboards, then let "Claude" write a ```gemini block and check
// that it reaches Gemini, that Gemini's answer comes back as Claude's next message, that Claude's follow-up block goes
// out, and that the exchange ends when Claude writes no block.
//
//   NODE_PATH=$(npm root -g) node port-pair/tests/port_pair.test.cjs     (from the experiments repo root)
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const PAIR = fs.readFileSync(path.join(ROOT, "port-pair/web/pair.js"), "utf8")
  .replace("https://austegard.com/experiments/port-pair/web/switchboard.html", "http://localhost:8100/port-pair/web/switchboard.html");
if (!PAIR.includes("localhost:8100")) throw new Error("switchboard URL not found in pair.js");

const GAP_MS = +(process.env.PP_GAP_MS || 5000); // time between the two bookmarklet clicks
const COOP = { "Cross-Origin-Opener-Policy": "same-origin-allow-popups" };
const FAKE_CLAUDE_CODE = `<!DOCTYPE html><html data-pp-site="claude.ai"><head><title>Fake Claude Code</title></head><body>
<div data-testid="epitaxy-virtual-transcript" style="width:600px;height:300px"></div>
<div contenteditable="true" role="textbox" data-testid="code-prompt-input" class="tiptap ProseMirror" aria-label="Prompt"></div>
<script>
  const host = document.querySelector('[data-testid="epitaxy-virtual-transcript"]');
  const props = { sessionId: "session_test", entries: [
    { author: "user", items: [{ kind: "text", text: "hello" }] },
    { author: "assistant", sourceUuid: "old", items: [{ kind: "text", text: "An earlier block that must not be sent:\\n\`\`\`gemini\\nold question\\n\`\`\`" }] } ] };
  host["__reactFiber$test"] = { memoizedProps: { other: 1 }, return: { memoizedProps: props, return: null } };
  window.prompts = []; let k = 0;
  window.claudeWrites = (text) => {
    const e = { author: "assistant", sourceUuid: "a" + (++k), items: [{ kind: "tools" }, { kind: "text", text: "" }] };
    props.entries = [...props.entries, e];
    let i = 0; const iv = setInterval(() => { i += 12; e.items[1].text = text.slice(0, i); if (i >= text.length) clearInterval(iv); }, 120);
  };
  const ed = document.querySelector('[data-testid="code-prompt-input"]');
  ed.addEventListener("paste", (ev) => { ev.preventDefault(); const p = document.createElement("p"); p.textContent = ev.clipboardData.getData("text/plain"); ed.append(p); });
  ed.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return; ev.preventDefault();
    const t = ed.innerText.trim(); if (!t) return; prompts.push(t); ed.textContent = "";
    props.entries = [...props.entries, { author: "user", items: [{ kind: "text", text: t }] }];
    setTimeout(() => claudeWrites(prompts.length === 1 ? "Good. One more:\\n\`\`\`gemini\\nAnd what is 3+3?\\n\`\`\`" : "That settles it."), 300);
  });
</script></body></html>`;
const FAKE_CLAUDE_CHAT = `<!DOCTYPE html><html data-pp-site="claude.ai"><head><title>Fake Claude chat</title></head><body>
<div class="font-claude-response"><p>Earlier reply</p></div>
<div class="font-claude-response"><p>Asking Gemini:</p><pre><code class="language-gemini">Is a hot dog a sandwich?</code></pre></div>
<div contenteditable="true" role="textbox" data-testid="chat-input" class="tiptap ProseMirror"></div>
</body></html>`;
const FAKE_GEMINI = `<!DOCTYPE html><html data-pp-site="gemini.google.com"><head><title>Fake Gemini</title></head><body>
<div id="msgs"></div>
<rich-textarea class="text-input-field_textarea ql-container ql-bubble" enterkeyhint="send"><div class="ql-editor textarea new-input-ui ql-blank" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Enter a prompt for Gemini" data-placeholder="Ask Gemini"><p><br></p></div><div class="ql-clipboard" contenteditable="true" tabindex="-1"></div></rich-textarea>
<button class="send-button" aria-label="Send message">Send</button>
<script>
  const ed = document.querySelector(".ql-editor");
  window.prompts = []; let n = 0;
  document.querySelector(".send-button").onclick = () => {
    const t = ed.innerText.trim(); if (!t) return; prompts.push(t); ed.textContent = ""; n++;
    const stop = document.createElement("button"); stop.setAttribute("aria-label", "Stop response"); document.body.append(stop);
    const mr = document.createElement("model-response"); const mc = document.createElement("message-content"); mr.append(mc); msgs.append(mr);
    const full = "Gemini reply " + n + ": the answer to " + JSON.stringify(t.slice(-16)) + " is in."; let i = 0;
    setTimeout(() => { const iv = setInterval(() => { i += 10; mc.textContent = full.slice(0, i); if (i >= full.length) { clearInterval(iv); stop.remove(); } }, 80); }, 600);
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
    serve(8101, (req, res) => page(req.url.startsWith("/code") ? FAKE_CLAUDE_CODE : FAKE_CLAUDE_CHAT, COOP)(req, res)),
    serve(8102, page(FAKE_GEMINI, { ...COOP, "Content-Security-Policy": "require-trusted-types-for 'script'" })),
    serve(8103, page(EVIL, COOP)),
  ]);
  const browser = await chromium.launch();
  const errors = [];
  const watch = (ctx) => ctx.on("page", (p) => {
    p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`));
    p.on("console", (m) => { if (m.type() === "error") errors.push(`${p.url()}: ${m.text()}`); });
  });
  const ctx = await browser.newContext(); watch(ctx);
  const run = async (tab) => (await Promise.all([tab.waitForEvent("popup"), tab.evaluate(PAIR)]))[0];
  const logOf = (tab) => tab.evaluate(() => [...document.querySelector("#port-pair-host").shadowRoot.querySelectorAll(".log div")].map((d) => d.textContent).join("\n"));
  try {
    const claude = await ctx.newPage(); await claude.goto("http://localhost:8101/code/session_test");
    const gemini = await ctx.newPage(); await gemini.goto("http://localhost:8102/");
    const popC = await run(claude);
    const closed = (p) => p.isClosed() ? Promise.resolve(true) : p.waitForEvent("close", { timeout: 8000 }).then(() => true, () => false);
    check("first switchboard closes before the second tab joins", await closed(popC));
    await claude.waitForTimeout(GAP_MS); // the worker must hold the first tab's place with no window open
    check("first tab still has its place in the switchboard", /Waiting for the other tab/.test(await claude.evaluate(() => document.querySelector("#port-pair-host").shadowRoot.querySelector(".st").textContent)));
    const popG = await run(gemini);
    const paired = (tab) => tab.waitForFunction(() => window.__portPair.state().peer, null, { timeout: 15000 }).then(() => true, () => false);
    check("claude tab paired", await paired(claude));
    check("gemini tab paired", await paired(gemini));
    check("claude tab detected as Claude Code", (await claude.evaluate(() => window.__portPair.state().site)) === "claude-code");
    check("gemini sees Claude Code", (await gemini.evaluate(() => window.__portPair.state().peer)) === "Claude Code");

    const evil = await ctx.newPage(); await evil.goto("http://localhost:8103/");
    const popE = await run(evil);
    await evil.waitForTimeout(3000);
    check("disallowed origin never links", !(await evil.evaluate(() => window.__portPair.state().linked)));
    check("switchboard logged the refusal", (await popE.textContent("body")).includes("refused a hello from http://localhost:8103"));
    await evil.close();

    check("second switchboard closes itself", await closed(popG));
    check("claude panel reports Paired", /^Paired/.test(await claude.evaluate(() => document.querySelector("#port-pair-host").shadowRoot.querySelector(".st").textContent)));
    await claude.waitForTimeout(2500);
    check("an earlier gemini block is not sent", (await gemini.evaluate(() => window.prompts.length)) === 0);

    await claude.evaluate(() => window.claudeWrites("Let me ask Gemini.\n```gemini\nWhat is 2+2?\n```\nI'll wait."));
    const done = await claude.waitForFunction(() => window.prompts.length >= 2, null, { timeout: 60000 }).then(() => true, () => false);
    await claude.waitForTimeout(6000); // the last reply has no block; nothing more should go out
    const flat = (a) => a.map((t) => t.replace(/\s+/g, " "));
    const pc = flat(await claude.evaluate(() => window.prompts));
    const pg = flat(await gemini.evaluate(() => window.prompts));
    check("exchange ran: 2 prompts to Gemini, 2 answers back to Claude", done && pg.length === 2 && pc.length === 2, `gemini ${pg.length}, claude ${pc.length}`);
    check("first Gemini prompt has the primer and Claude's block", /^You are now talking with Claude/.test(pg[0] || "") && (pg[0] || "").endsWith("What is 2+2?"), JSON.stringify((pg[0] || "").slice(-40)));
    check("second Gemini prompt is the follow-up block alone", pg[1] === "And what is 3+3?", JSON.stringify(pg[1]));
    check("Gemini's answer arrives as Claude's message", /^Gemini: Gemini reply 1/.test(pc[0] || ""), JSON.stringify((pc[0] || "").slice(0, 50)));
    check("text outside the block is not sent", !pg.some((t) => /Let me ask|I'll wait/.test(t)));
    const lc = await logOf(claude), lg = await logOf(gemini);
    check("claude side used the code composer and Enter", /code-prompt-input/.test(lc) && /sent via Enter/.test(lc), lc.split("\n").slice(-4).join(" | "));
    check("gemini side used the copied composer markup", /rich-textarea \.ql-editor/.test(lg) && /sent via click/.test(lg), lg.split("\n").slice(-4).join(" | "));

    // claude.ai chat: a rendered ```gemini block is found in the DOM. Own context, so it gets its own switchboard worker.
    const ctx2 = await browser.newContext(); watch(ctx2);
    const chat = await ctx2.newPage(); await chat.goto("http://localhost:8101/");
    await run(chat);
    const blocks = await chat.evaluate(() => window.__portPair.blocks());
    check("chat page: detected as claude.ai chat", (await chat.evaluate(() => window.__portPair.state().site)) === "claude-chat");
    await chat.evaluate(() => window.__portPair.start("Ask Gemini whether a hot dog is a sandwich."));
    const box = await chat.evaluate(() => document.querySelector('[data-testid="chat-input"]').innerText);
    check("Start puts the primer and the topic in the chat box", /Do not use any tool, connector, MCP server/.test(box) && /hot dog is a sandwich/.test(box), JSON.stringify(box.slice(0, 60)));
    const top = await chat.evaluate(() => getComputedStyle(document.querySelector("#port-pair-host").shadowRoot.querySelector(".box")).top);
    check("panel sits at the top", top === "16px", top);
    check("chat page: finds the rendered gemini block", blocks && blocks.length === 1 && blocks[0].text === "Is a hot dog a sandwich?", JSON.stringify(blocks));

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
