// Test images with known text: tall phone screenshots, tilted receipts, tall two-column pages, tall tables, wide strips,
// and ordinary pages that must stay whole.  node run/render.mjs OUT
// With --sweep instead: one column of prose at several lengths and print sizes, named s<font px>x<pixel ratio>_<length/width>.
// Writes OUT/<name>.png, .gray (raw bytes) and .json ({ w, h, text }). The prose is this repository's own RESULTS.md files.
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire("/")("playwright");
const out = process.argv[2], ROOT = new URL("../../", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const clean = (s) => s.replace(/<!--.*?-->/gs, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*_|#<>]/g, "").replace(/\s+/g, " ").trim();
const paras = readdirSync(ROOT).filter((d) => existsSync(`${ROOT}${d}/RESULTS.md`)).flatMap((d) => readFileSync(`${ROOT}${d}/RESULTS.md`, "utf8").split(/\n\n+/))
  .filter((p) => /^[A-Z]/.test(p)).map(clean).filter((p) => p.length > 120 && p.length < 700 && /^[\x20-\x7e]+$/.test(p));
let at = 0;
const take = (n) => { const r = []; while (r.length < n) r.push(paras[at++ % paras.length]); return r; };
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ITEMS = "Oat milk,Rye bread,Butter,Coffee beans,Tomatoes,Brown rice,Olive oil,Goat cheese,Apples,Dish soap,Salmon fillet,Red onions,Yoghurt,Black tea,Paper towels,Carrots".split(",");
const cases = [];
const add = (name, width, dpr, css, body, text) => cases.push({ name, width, dpr, css, body, text });
for (const [n, k] of [["a", 9], ["b", 16], ["c", 30]]) { const p = take(k); add(`article_${n}`, 390, 3, "body{font:17px/1.5 Georgia,serif;margin:20px}", p.map((x) => `<p>${esc(x)}</p>`).join(""), p); }
{ const p = take(16); add("article_1x", 390, 1, "body{font:15px/1.4 Arial;margin:14px}", p.map((x) => `<p>${esc(x)}</p>`).join(""), p); }
{ const p = take(26).map((x) => x.split(/(?<=[.:;]) /)[0]); add("chat_dark", 390, 3, "body{background:#0b141a;color:#e9edef;font:16px/1.35 Arial;margin:10px}p{max-width:78%;background:#202c33;border-radius:10px;padding:8px 10px;margin:6px 0;width:fit-content}p:nth-child(even){margin-left:auto;background:#005c4b}", p.map((x) => `<p>${esc(x)}</p>`).join(""), p); }
for (const [n, deg] of [["straight", 0], ["tilted", 2], ["tilted_back", -3]]) {
  const r = Array.from({ length: 70 }, () => [ITEMS[(rnd() * ITEMS.length) | 0], (rnd() * 40 + 1).toFixed(2)]);
  add(`receipt_${n}`, 380, 2, `html{background:#777}body{margin:60px 40px;background:#fff;padding:16px;font:14px/1.45 'Courier New',monospace;transform:rotate(${deg}deg)}div{display:flex;justify-content:space-between}`, r.map(([a, b]) => `<div><span>${a}</span><span>${b}</span></div>`).join(""), r.map((x) => x.join(" ")));
}
{ const l = take(14), r = take(14); add("two_columns", 640, 2, "body{font:13px/1.4 Georgia;margin:20px;display:flex;gap:26px}div{flex:1}", `<div>${l.map((x) => `<p>${esc(x)}</p>`).join("")}</div><div style="padding-top:9px">${r.map((x) => `<p>${esc(x)}</p>`).join("")}</div>`, [...l, ...r]); }
{ const rows = Array.from({ length: 110 }, (_, i) => [String(i + 1), ITEMS[(rnd() * ITEMS.length) | 0], String((rnd() * 900) | 0), (rnd() * 90).toFixed(2)]);
  add("table", 480, 2, "body{margin:14px;font:14px Arial}table{border-collapse:collapse;width:100%}td,th{border:1px solid #666;padding:4px 8px;text-align:left}", `<table><tr><th>No</th><th>Item</th><th>Count</th><th>Price</th></tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`, ["No Item Count Price", ...rows.map((r) => r.join(" "))]); }
{ const p = take(12); add("wide_columns", 2600, 2, "body{font:15px/1.4 Georgia;margin:20px;columns:6;column-gap:34px;height:480px;column-fill:auto}p{margin:0 0 10px}", p.map((x) => `<p>${esc(x)}</p>`).join(""), p); }
{ const p = [take(3).join(" ")]; add("wide_strip", 0, 2, "body{font:18px Arial;margin:12px;white-space:nowrap;width:max-content}p{margin:0}", `<p>${esc(p[0].slice(0, 700))}</p>`, [p[0].slice(0, 700)]); }
{ const p = take(8); add("a4", 794, 2, "body{font:16px/1.5 Georgia;margin:60px;height:1003px;overflow:hidden}", p.map((x) => `<p>${esc(x)}</p>`).join(""), p); }
{ const p = take(3); add("phone_screen", 390, 3, "body{font:17px/1.5 Arial;margin:20px;height:804px;overflow:hidden}", p.map((x) => `<p>${esc(x)}</p>`).join(""), p); }
if (process.argv.includes("--sweep")) {
  cases.length = 0;
  for (const [font, dpr] of [[17, 3], [12, 2], [10, 1.5]]) for (const k of [3, 5, 7, 10, 15, 22, 32]) { const n = Math.max(1, Math.round(k * (17 / font) ** 2)), p = take(n); add(`s${font}x${dpr}_${k}`, 390, dpr, `body{font:${font}px/1.45 Georgia,serif;margin:16px}`, p.map((x) => `<p>${esc(x)}</p>`).join(""), p); }
}
const b = await chromium.launch();
for (const c of cases) {
  const page = await b.newPage({ viewport: { width: c.width || 800, height: 60 }, deviceScaleFactor: c.dpr });
  await page.setContent(`<!doctype html><meta charset=utf-8><style>${c.css}</style><body>${c.body}`);
  const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
  if (!c.width) await page.setViewportSize({ width: size[0], height: size[1] });
  const png = await page.screenshot({ path: `${out}/${c.name}.png`, fullPage: true });
  const g = await page.evaluate(async (src) => {
    const im = new Image(); im.src = src; await im.decode();
    const cv = new OffscreenCanvas(im.width, im.height), x = cv.getContext("2d"); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, im.width, im.height).data, o = new Uint8Array(im.width * im.height);
    for (let i = 0; i < o.length; i++) o[i] = (d[4 * i] * 4899 + d[4 * i + 1] * 9617 + d[4 * i + 2] * 1868 + 8192) >> 14;
    let s = ""; for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768));
    return { w: im.width, h: im.height, d: btoa(s) };
  }, `data:image/png;base64,${png.toString("base64")}`);
  writeFileSync(`${out}/${c.name}.gray`, Buffer.from(g.d, "base64"));
  writeFileSync(`${out}/${c.name}.json`, JSON.stringify({ w: g.w, h: g.h, text: c.text.join("\n") }));
  console.log(c.name, `${g.w}x${g.h}`, (Math.max(g.w, g.h) / Math.min(g.w, g.h)).toFixed(1));
  await page.close();
}
await b.close();
