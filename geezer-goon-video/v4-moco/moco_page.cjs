// Opens the MoCo page in headless Chromium without its frame loop, from a local checkout of oaustegard.github.io.
// Blocks of the scene come from the page's public bucket and are kept in MOCO_CACHE. The checkout is never written to:
// the few changes the film needs are made to the files as they are served (PATCH).
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), crypto = require("crypto"), { execFileSync } = require("child_process");
const HERE = __dirname, MOCO = process.env.MOCO_DIR || path.resolve(HERE, "../../../oaustegard/oaustegard.github.io/fun-and-games/moco"), CACHE = process.env.MOCO_CACHE || "/tmp/moco-cache", ORIGIN = "http://localhost:8000";
const PATCH = {};      // served path -> [[old, new], ...]; each old text must occur exactly once
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".css": "text/css", ".json": "application/json", ".webp": "image/webp" };

function remote(url) {
  const f = path.join(CACHE, crypto.createHash("sha1").update(url).digest("hex")); fs.mkdirSync(CACHE, { recursive: true });
  if (!fs.existsSync(f)) { const t = f + "." + process.pid; execFileSync("curl", ["-sSf", "--retry", "4", "--max-time", "90", "-o", t, url]); fs.renameSync(t, f); }
  return fs.readFileSync(f);
}
async function serve(route) {
  const url = route.request().url().split(/[?#]/)[0];
  try {
    if (!url.startsWith(ORIGIN)) return await route.fulfill({ status: 200, body: remote(url), headers: { "access-control-allow-origin": "*", "content-type": "application/octet-stream" } });
    const rel = url.slice(ORIGIN.length + 1) || "index.html", p = rel.startsWith("film/") ? path.join(HERE, rel.slice(5)) : rel.startsWith("v2/") ? path.join(HERE, "../v2/web", rel.slice(3)) : path.join(MOCO, rel);
    if (!fs.existsSync(p)) return await route.fulfill({ status: 404, body: "" });
    let b = fs.readFileSync(p);
    if (PATCH[rel]) { let s = b.toString(); for (const [a, c] of PATCH[rel]) { if (s.split(a).length !== 2) throw new Error("patch does not match once: " + rel + " " + a.slice(0, 60)); s = s.replace(a, () => c); } b = Buffer.from(s); }
    await route.fulfill({ status: 200, body: b, headers: { "content-type": TYPES[path.extname(p)] || "application/octet-stream" } });
  } catch (e) { console.log("serve failed", url, String(e).slice(0, 200)); await route.abort().catch(() => {}); }
}
async function openMoco({ w = 1920, h = 1080, query = "", gl = process.env.GL || "swiftshader", timeout = 900000 } = {}) {
  const b = await chromium.launch({ args: ["--no-sandbox", "--force-color-profile=srgb", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--use-gl=angle", "--use-angle=" + gl] });
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, serviceWorkers: "block" }), pg = await ctx.newPage(), logs = [];
  pg.setDefaultTimeout(timeout); pg.on("console", (m) => logs.push(m.text())); pg.on("pageerror", (e) => logs.push("PAGEERROR " + e)); await pg.context().route("**/*", serve);
  await pg.goto(`${ORIGIN}/index.html?still=1&detail=high&weather=fair${query}`); await pg.waitForFunction(() => window.moco, null, { timeout }); return { b, pg, logs };
}
module.exports = { openMoco, serve, PATCH, HERE, MOCO };
