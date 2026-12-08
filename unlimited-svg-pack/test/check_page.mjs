// Smoke test of web/index.html in headless Chromium, with the mock engine (?mock=1): no model, no GPU needed.
//   node test/check_page.mjs [--shot out/page-mock.png] [--python /home/user/venvs/usvg/bin/python] [--headed]
// Serves the experiments checkout (so ../../gpu-bridge/web/relay.js resolves), then:
//   1. picks a sample, generates, watches the preview grow while tokens stream (an <svg> that gains elements), checks
//      the input sits beside the preview, the token count and tokens/s show, Download yields the SVG text and Copy
//      puts it on the clipboard; saves a screenshot (default out/page-mock.png)
//   2. Stop mid-stream keeps a closed, well-formed partial SVG; the token limit closes it off as well
//   3. svgview.js on dirty and cut-off text: script, foreignObject, event handlers, external links and styles are
//      gone, a cut tag is dropped, open tags are closed, a missing xmlns is repaired
//   4. paste, drop, the file picker (with an EXIF-rotated JPEG), and toPixels on a real bitmap against PIL
//   5. no WebGPU (and no ?mock): the message shows and Generate stays off
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const here = path.dirname(fileURLToPath(import.meta.url));
const PACK = path.resolve(here, "..");
const ROOT = path.resolve(PACK, "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const shotPath = path.resolve(PACK, arg("shot", "out/page-mock.png"));
const py = arg("python", process.env.USVG_PYTHON || "/home/user/venvs/usvg/bin/python");
fs.mkdirSync(path.dirname(shotPath), { recursive: true });

const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const srv = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream", "Content-Length": fs.statSync(f).size, "Cache-Control": "no-store" });
  fs.createReadStream(f).pipe(res);
}).listen(0, "127.0.0.1");
await new Promise((r) => srv.once("listening", r));
const BASE = `http://127.0.0.1:${srv.address().port}/unlimited-svg-pack/web/`;

const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail !== "" ? "  " + detail : ""}`); return ok; };
const errors = [];
const wellFormed = (page, text) => page.evaluate((t) => { const d = new DOMParser().parseFromString(t, "image/svg+xml"); return !d.getElementsByTagName("parsererror").length && d.documentElement.localName === "svg"; }, text);

let browser;
try {
  browser = await chromium.launch({ headless: !process.argv.includes("--headed"), args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(BASE).origin });
  const watch = (page) => {
    page.on("pageerror", (e) => { errors.push("pageerror: " + e.message); console.log("  [pageerror]", e.message); });
    page.on("console", (m) => {
      if (m.type() === "error" && !/favicon/.test(m.location().url || "")) { errors.push("console.error: " + m.text().slice(0, 300)); console.log("  [console.error]", m.text().slice(0, 300)); }
    });
  };
  const open = async (query = "mock=1&mocktps=1500&mockprefill=150", init) => {
    const page = await context.newPage();
    watch(page);
    if (init) await page.addInitScript(init);
    await page.goto(BASE + "index.html?" + query);
    await page.waitForFunction("window.__usvg && window.__usvg.ready", null, { timeout: 15000 });
    return page;
  };
  const waitDone = (page, ms = 90000) => page.waitForFunction("window.__done !== undefined", null, { timeout: ms, polling: 50 });
  const pickSample = async (page, id) => {
    await page.click(`#samples button[data-sample=${id}]`);
    await page.waitForFunction((id) => window.__usvg.state.image && window.__usvg.state.image.name === id + ".png", id, { timeout: 15000 });
  };

  // build id: the page's constant and build.json must agree, or a cached page would reload forever
  const buildJson = JSON.parse(fs.readFileSync(path.join(PACK, "web", "build.json"), "utf8")).build;
  const buildApp = /const BUILD = "([^"]+)"/.exec(fs.readFileSync(path.join(PACK, "web", "app.js"), "utf8"))[1];
  check("build.json matches BUILD in app.js", buildJson === buildApp, buildJson);

  // --- 1. the main run ---------------------------------------------------------------------------------
  {
    const page = await open();
    check("sample buttons", (await page.locator("#samples button").count()) >= 2, `${await page.locator("#samples button").count()} samples`);
    check("Generate is off before an image is chosen", await page.isDisabled("#go"));
    check("mock note shown, no WebGPU message", (await page.isVisible("#mocknote")) && !(await page.isVisible("#nogpu")));
    await pickSample(page, "chart");
    check("Generate is on after picking a sample", !(await page.isDisabled("#go")));
    check("input image shown", await page.evaluate(() => { const i = document.getElementById("inimg"); return !i.hidden && i.naturalWidth === 640 && i.naturalHeight === 420; }));
    await page.click("#go");
    check("Stop is on while generating", !(await page.isDisabled("#stop")));
    const seen = [];
    const t0 = Date.now();
    for (;;) {
      const s = await page.evaluate(() => ({ done: window.__done !== undefined, n: window.__usvg.state.run ? window.__usvg.state.run.n : 0,
        el: document.querySelectorAll("#preview svg *").length, svg: !!document.querySelector("#preview svg"), stats: document.getElementById("stats").textContent }));
      seen.push(s);
      if (s.done || Date.now() - t0 > 90000) break;
      await page.waitForTimeout(60);
    }
    const done = await page.evaluate(() => window.__done);
    check("generation finished", !!done && done.complete && done.stopped === "eos", done ? `${done.tokens} tokens, ${done.ms} ms, stopped=${done.stopped}` : "no result");
    const counts = [...new Set(seen.map((s) => s.el).filter((n) => n > 0))];
    check("preview is an <svg> with elements", await page.evaluate(() => document.querySelectorAll("#preview svg *").length > 20), `${seen.at(-1).el} elements at the end`);
    check("preview grew while tokens streamed", counts.length >= 3 && counts[0] < counts.at(-1), `${counts.length} distinct element counts seen, first ${counts[0]}, last ${counts.at(-1)}`);
    check("token count and tokens/s shown", /[\d,]+ tokens · [\d.]+ tokens\/s · [\d.]+ s/.test(seen.at(-1).stats) && done.tokens > 500 && done.tokPerS > 0, seen.at(-1).stats);
    check("a stats line appeared mid-stream", seen.some((s) => !s.done && /tokens/.test(s.stats) && s.n > 0));
    const box = await page.evaluate(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return { i: r("inimg"), p: r("preview") }; });
    check("input image sits beside the preview", box.i.right <= box.p.left + 1 && Math.abs(box.i.top - box.p.top) < 400 && box.i.width > 50 && box.p.width > 50, `input x ${Math.round(box.i.left)}-${Math.round(box.i.right)}, preview x ${Math.round(box.p.left)}-${Math.round(box.p.right)}`);
    check("SVG text pane holds the text", (await page.evaluate(() => document.getElementById("raw").textContent)) === done.text);
    check("Copy and Download are on", !(await page.isDisabled("#copy")) && !(await page.isDisabled("#dl")));
    check("status says done", /^Done: /.test(await page.textContent("#status")), await page.textContent("#status"));
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#dl")]);
    const svgFile = fs.readFileSync(await dl.path(), "utf8");
    check("Download yields the SVG text", svgFile.startsWith("<svg") && svgFile.trimEnd().endsWith("</svg>") && svgFile === done.svg && svgFile === done.text && (await wellFormed(page, svgFile)),
      `${dl.suggestedFilename()}, ${svgFile.length} chars, well-formed XML`);
    await page.click("#copy");
    check("Copy puts the SVG on the clipboard", (await page.evaluate(() => navigator.clipboard.readText())) === svgFile);
    await page.screenshot({ path: shotPath, fullPage: true });
    check("screenshot saved", fs.existsSync(shotPath), path.relative(PACK, shotPath));
    await page.close();
  }

  // --- 2. stop, and the token limit ------------------------------------------------------------------
  {
    const page = await open("mock=1&mocktps=120&mockprefill=100");
    await pickSample(page, "diagram");
    await page.click("#go");
    await page.waitForFunction("window.__usvg.state.run && window.__usvg.state.run.n > 120", null, { timeout: 20000, polling: 50 });
    await page.click("#stop");
    await waitDone(page, 20000);
    const done = await page.evaluate(() => window.__done);
    check("Stop ends the run with a partial SVG", done.stopped === "abort" && !done.complete && done.tokens > 120 && done.tokens < 1500, `${done.tokens} tokens`);
    check("partial preview is an <svg> with elements", await page.evaluate(() => document.querySelectorAll("#preview svg *").length > 2));
    check("status says stopped", /^Stopped/.test(await page.textContent("#status")), await page.textContent("#status"));
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#dl")]);
    const txt = fs.readFileSync(await dl.path(), "utf8");
    check("partial Download is closed and well-formed", txt.trimEnd().endsWith("</svg>") && (await wellFormed(page, txt)) && /-partial\.svg$/.test(dl.suggestedFilename()) && txt.length < done.text.length + 400, `${dl.suggestedFilename()}, ${txt.length} chars from ${done.text.length} written`);
    check("controls are back after Stop", !(await page.isDisabled("#go")) && (await page.isDisabled("#stop")));
    // a second run after a stop works, and Max tokens stops it at the limit
    await page.goto(BASE + "index.html?mock=1&mocktps=3000&mockprefill=50&max=300");
    await page.waitForFunction("window.__usvg && window.__usvg.ready");
    await pickSample(page, "icon");
    await page.click("#go");
    await waitDone(page, 20000);
    const lim = await page.evaluate(() => ({ d: window.__done, status: document.getElementById("status").textContent, el: document.querySelectorAll("#preview svg *").length }));
    check("token limit stops the run and closes the SVG", lim.d.stopped === "max" && lim.d.tokens === 300 && !lim.d.complete && lim.d.svg.trimEnd().endsWith("</svg>") && /token limit/.test(lim.status) && lim.el > 3, `${lim.d.tokens} tokens; ${lim.status.slice(0, 70)}`);
    await page.close();
  }

  // --- 3. svgview.js ---------------------------------------------------------------------------------
  {
    const page = await open();
    const r = await page.evaluate(async () => {
      const SV = await import("/unlimited-svg-pack/web/svgview.js");
      const out = {};
      const dirty = `chatter <svg xmlns="http://www.w3.org/2000/svg" onload="window.__pwned=1" width="100" height="50">
        <script>window.__pwned=2</script><foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">hi</div></foreignObject>
        <image href="http://evil.example/x.png" width="5" height="5"/><image href="data:image/png;base64,iVBORw0KGgo=" width="5" height="5"/>
        <a xlink:href="javascript:window.__pwned=3" xmlns:xlink="http://www.w3.org/1999/xlink"><rect onclick="window.__pwned=4" width="5" height="5" fill="url(http://evil.example/p.svg#a)" style="fill:url(//evil.example/q)"/></a>
        <set attributeName="href" to="javascript:window.__pwned=5"/>
        <style>@import url(http://evil.example/s.css); rect { fill: red }</style><style>rect { fill: blue } svg { opacity: .9 } body { display: none }</style>
        <use href="#a"/><circle id="a" r="3" fill="url(#g)"/></svg> trailing words`;
      const p = SV.prepare(dirty);
      out.ok = p.ok; out.complete = p.complete; out.removed = p.removed;
      const text = SV.svgText(p);
      out.text = text;
      const bad = ["<script", "foreignObject", "onload", "onclick", "evil.example", "javascript:", "@import", "__pwned", "http://evil"].filter((b) => text.includes(b));
      out.bad = bad;
      out.keeps = { use: /<use[^>]* href="#a"/.test(text), dataImage: text.includes("data:image/png"), style: text.includes("fill: blue"), circle: /<circle/.test(text), gradient: text.includes("url(#g)") };
      const shown = SV.forDisplay(p.el);
      document.body.appendChild(shown);
      out.scoped = [...shown.querySelectorAll("style")].map((s) => s.textContent);
      out.bodyHidden = getComputedStyle(document.body).display === "none";
      out.pwned = window.__pwned;
      shown.remove();
      out.wellFormed = (() => { const d = new DOMParser().parseFromString(text, "image/svg+xml"); return !d.getElementsByTagName("parsererror").length; })();
      // cut off in the middle of a tag, an attribute value, a text node
      const cuts = {};
      for (const [k, t] of Object.entries({
        tag: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g><rect width="5" height="5"/><pa',
        attr: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g><rect width="5" height="5"/><path d="M 0 0 L 4',
        afterAttr: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g><rect width="5" height="5"/><path d="M 0 0 L 4 4" fill="red"',
        text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g><text x="1" y="5">Hel',
        root: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1',
        none: 'Here is the SVG: <sv',
      })) {
        const q = SV.prepare(t);
        const s = q.ok ? SV.svgText(q) : null;
        cuts[k] = { ok: q.ok, complete: q.complete, elements: q.ok ? SV.countElements(q.el) : 0, text: s, wf: s ? (() => { const d = new DOMParser().parseFromString(s, "image/svg+xml"); return !d.getElementsByTagName("parsererror").length; })() : null };
      }
      out.cuts = cuts;
      const noxmlns = SV.prepare('<svg viewBox="0 0 10 10"><rect width="5" height="5"/><text>a &amp; b &nbsp; c & d</text></svg>');
      out.noxmlns = { ok: noxmlns.ok, via: noxmlns.via, complete: noxmlns.complete, text: SV.svgText(noxmlns) };
      const nested = SV.extractSvg('<svg><svg><g/></svg><rect/></svg> tail <svg/>');
      out.nested = nested;
      const comment = SV.extractSvg('<svg><!-- </svg> --><rect/></svg>x');
      out.comment = comment;
      const selfClosed = SV.extractSvg('x <svg width="1"/> y');
      out.selfClosed = selfClosed;
      return out;
    });
    check("svgview: dirty SVG parsed, found after chatter and cut at </svg>", r.ok && r.complete && r.removed.count >= 9, `${r.removed.count} removed: ${JSON.stringify(r.removed.kinds)}`);
    check("svgview: no script, foreignObject, handlers, external links or imports survive", r.bad.length === 0, r.bad.join(", ") || "clean");
    check("svgview: nothing executed", r.pwned === undefined);
    check("svgview: safe parts are kept (use #, data:image, style, circle, url(#))", Object.values(r.keeps).every(Boolean), JSON.stringify(r.keeps));
    check("svgview: sanitized text is well-formed XML", r.wellFormed);
    check("svgview: page styles cannot be hit by the SVG's <style>", !r.bodyHidden && r.scoped.every((s) => !/(^|\s|\})\s*(body|html)\b/.test(s)) && r.scoped.some((s) => s.includes(".usvg-out rect")), r.scoped.map((s) => s.replace(/\s+/g, " ")).join(" | "));
    check("svgview: cut in a tag name, attribute value, after an attribute: the partial tag is dropped, the rest closed",
      ["tag", "attr", "afterAttr"].every((k) => r.cuts[k].ok && !r.cuts[k].complete && r.cuts[k].elements === 3 && r.cuts[k].wf && /<g><rect[^>]*\/?>(<\/rect>)?<\/g><\/svg>$/.test(r.cuts[k].text)), r.cuts.attr.text);
    check("svgview: cut in a text node keeps the text so far", r.cuts.text.ok && /<text[^>]*>Hel<\/text><\/g><\/svg>$/.test(r.cuts.text.text) && r.cuts.text.wf, r.cuts.text.text && r.cuts.text.text.slice(-50));
    check("svgview: an unfinished root start tag, or no <svg> yet, is not ok", !r.cuts.root.ok && !r.cuts.none.ok);
    check("svgview: missing xmlns and a stray & are repaired", r.noxmlns.ok && r.noxmlns.via === "html" && r.noxmlns.text.includes('xmlns="http://www.w3.org/2000/svg"') && !/& d/.test(r.noxmlns.text), r.noxmlns.text);
    check("svgview: nested <svg>, a </svg> in a comment, a self-closed root",
      r.nested.complete && r.nested.svg === "<svg><svg><g/></svg><rect/></svg>" && r.comment.complete && r.comment.svg === "<svg><!-- </svg> --><rect/></svg>" && r.selfClosed.complete && r.selfClosed.svg === '<svg width="1"/>');
    await page.close();
  }

  // --- 4. paste, drop, the file picker, toPixels on a bitmap ----------------------------------------------
  {
    const tmp = path.join(PACK, "out", "page-test");
    fs.mkdirSync(tmp, { recursive: true });
    const pyCode = `
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
out = Path(sys.argv[1]); samples = Path(sys.argv[2])
def flatten_alpha(image):
    if image.mode not in ("RGBA", "LA", "PA") and "transparency" not in image.info:
        return image.convert("RGB")
    rgba = image.convert("RGBA")
    white = Image.new("RGB", rgba.size, (255, 255, 255))
    white.paste(rgba, mask=rgba.getchannel("A"))
    return white
for p in sorted(samples.glob("*.png")):
    with Image.open(p) as im:
        im.load()
        padded = ImageOps.pad(flatten_alpha(ImageOps.exif_transpose(im)), (512, 512), method=Image.Resampling.BICUBIC, color=(127, 127, 127))
        np.asarray(padded, np.uint8).tofile(out / (p.stem + ".S512.rgb"))
img = Image.new("RGB", (60, 30)); px = img.load()
for x in range(60):
    for y in range(30): px[x, y] = (x * 4, y * 8, 120)
ex = Image.Exif(); ex[0x0112] = 6
img.save(out / "exif6.jpg", "JPEG", quality=95, exif=ex.tobytes())
`;
    execFileSync(py, ["-I", "-c", pyCode, tmp, path.join(PACK, "web", "samples")], { stdio: ["ignore", "inherit", "inherit"] });
    const page = await open();
    // the file picker, with an EXIF-rotated JPEG (stored 60 x 30, orientation 6: shown 30 x 60)
    await page.setInputFiles("#file", path.join(tmp, "exif6.jpg"));
    await page.waitForFunction("window.__usvg.state.image && window.__usvg.state.image.name === 'exif6.jpg'", null, { timeout: 10000 });
    const ex = await page.evaluate(() => { const i = window.__usvg.state.image; return { w: i.width, h: i.height, nat: [document.getElementById("inimg").naturalWidth, document.getElementById("inimg").naturalHeight] }; });
    check("file picker: EXIF orientation applied (60 x 30 stored, 30 x 60 read)", ex.w === 30 && ex.h === 60 && ex.nat[0] === 30 && ex.nat[1] === 60, JSON.stringify(ex));
    // paste
    await page.evaluate(async () => {
      const blob = await (await fetch("/unlimited-svg-pack/web/samples/icon.png")).blob();
      const dt = new DataTransfer(); dt.items.add(new File([blob], "image.png", { type: "image/png" }));
      document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction("window.__usvg.state.image && window.__usvg.state.image.name === 'pasted-image.png'", null, { timeout: 10000 });
    check("paste: an image on the clipboard becomes the input", (await page.evaluate(() => window.__usvg.state.image.width)) === 512);
    // drop
    await page.evaluate(async () => {
      const blob = await (await fetch("/unlimited-svg-pack/web/samples/drawing.png")).blob();
      const dt = new DataTransfer(); dt.items.add(new File([blob], "dropped.png", { type: "image/png" }));
      document.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, bubbles: true, cancelable: true }));
      window.__overClass = document.getElementById("drop").className;
      document.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction("window.__usvg.state.image && window.__usvg.state.image.name === 'dropped.png'", null, { timeout: 10000 });
    check("drop: a dropped image becomes the input, the target lights up while dragging", /over/.test(await page.evaluate(() => window.__overClass)) && !/over/.test(await page.getAttribute("#drop", "class") || ""));
    // a non-image is refused with a message, not a crash
    await page.setInputFiles("#file", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await page.waitForFunction("document.getElementById('status').className === 'err'", null, { timeout: 5000 });
    check("a text file is refused with a message", /not an image/.test(await page.textContent("#status")), await page.textContent("#status"));
    for (let i = errors.length - 1; i >= 0; i--) if (/notes\.txt is not an image/.test(errors[i])) errors.splice(i, 1);   // the page logs the refusal it just showed
    // toPixels on browser-decoded bitmaps, against PIL's pad of the same files, at S = 512
    for (const name of ["icon", "chart", "diagram", "drawing"]) {
      const b64 = await page.evaluate(async (name) => {
        const { toPixels } = await import("/unlimited-svg-pack/web/preprocess.js");
        const blob = await (await fetch(`/unlimited-svg-pack/web/samples/${name}.png`)).blob();
        const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
        const px = toPixels(bmp, 512), n = 512 * 512, u8 = new Uint8Array(3 * n);
        for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) u8[i * 3 + c] = Math.round((px[c * n + i] * 0.5 + 0.5) * 255);
        let bin = ""; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return btoa(bin);
      }, name);
      const got = Buffer.from(b64, "base64"), want = fs.readFileSync(path.join(tmp, `${name}.S512.rgb`));
      let max = 0, nd = 0;
      for (let i = 0; i < want.length; i++) { const d = Math.abs(got[i] - want[i]); if (d) { nd++; if (d > max) max = d; } }
      check(`toPixels on a browser bitmap vs PIL: ${name}.png at S = 512`, got.length === want.length && max <= (name === "icon" ? 2 : 0), `max level diff ${max}, ${nd} of ${want.length} bytes differ${name === "icon" ? " (partly transparent edges: canvas stores premultiplied colour)" : ""}`);
    }
    await page.close();
  }

  // --- 5. no WebGPU ---------------------------------------------------------------------------------
  {
    const page = await open("", () => { Object.defineProperty(Navigator.prototype, "gpu", { get() { return undefined; } }); });
    await pickSample(page, "icon");
    check("no WebGPU: the message shows", (await page.isVisible("#nogpu")) && /WebGPU is not available/.test(await page.textContent("#nogpu")));
    check("no WebGPU: Generate stays off", await page.isDisabled("#go"));
    await page.close();
  }
  check("no page errors or console errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} catch (e) {
  check("test ran to the end", false, String(e && e.stack || e).split("\n").slice(0, 4).join(" | "));
} finally {
  if (browser) await browser.close();
  srv.close();
}
const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.join(PACK, "out", "page-mock.json"), JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 1));
console.log(`\n${results.length - failed.length} of ${results.length} checks passed${failed.length ? "; failed: " + failed.map((f) => f.name).join("; ") : ""}`);
console.log("screenshot: " + shotPath);
process.exit(failed.length ? 1 : 0);
