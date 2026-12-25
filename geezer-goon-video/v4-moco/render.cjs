// node render.cjs CLIMB.json OUTDIR scene [shot ...]          draw the 3D frames (resumes: frames on disk are kept)
// node render.cjs CLIMB.json OUTDIR still SECONDS ...          single composed frames; SCALE=.5 for half size
// node render.cjs CLIMB.json OUTDIR overlay                    lay v2's lyrics, HUD and map over the 3D frames
const fs = require("fs"), path = require("path"), { openMoco, PATCH, HERE } = require("./moco_page.cjs");
const [climb, out, mode, ...rest] = process.argv.slice(2), ride = JSON.parse(fs.readFileSync(climb)), film = JSON.parse(fs.readFileSync(path.join(HERE, "shots.json"))), SCALE = +(process.env.SCALE || 1), FPS = film.fps;
fs.mkdirSync(out + "/scene", { recursive: true }); fs.mkdirSync(out + "/final", { recursive: true });
PATCH["js/main.js"] = [["summer: [5, 21, -240]", "summer: [8, 9, -240]"]];              // 9 September
// jerseys, bikes, helmets and faces of the riders named in the song, after CAST in v2/web/rider.js
PATCH["js/peloton.js"] = [
  ["[[0xd8402f, 0x20262c, 0xf0efe9], [0xf2b632, 0x2d5fa8, 0x23272b], [0x2b8c86, 0xe8e6df, 0x2b8c86], [0xe9e6de, 0xc23b2e, 0xc23b2e], [0x6b4a9c, 0x3b3f45, 0xf0efe9]]", "[[0x2a9d8f, 0xcfd4dc, 0x262626], [0xf4a261, 0xf4a261, 0xe63946], [0xe63946, 0xe63946, 0xffffff], [0xffd23f, 0xffd23f, 0x1b1b1b], [0x8e44ad, 0x3b3f45, 0xf0efe9]]"],
  ["{ shape: 1, skin: 0xe2b598, hair: 0x6b4423 }, { shape: .1, skin: 0x8a5a3c, hair: 0x14100e }, { shape: .9, skin: 0xc8946f }", "{ shape: 0, skin: 0xf0c4a0, hair: 0x8a8a8a }, { shape: 0, skin: 0xe0ac86, hair: 0x3a2a1a }, { shape: 0, skin: 0xb98056, hair: 0x1b1b1b }"],
  ["[{ shape: 0, skin: 0xd8a688 }", "[{ shape: 0, skin: 0xc98f63, hair: 0x1b1b1b }"]];
PATCH["js/ride.js"] = [['embody(new Cyclist("road"), "road", {},', 'embody(new Cyclist("road", { paint: 0x6b7f3a, top: 0x1d6fb8, helmet: 0xf4f4f4, trim: 0x2a2a2a }), "road", { top: 0x1d6fb8, skin: 0xe8b894, hair: 0x5a3b24 },']];
const num = (f) => String(f).padStart(5, "0"), F0 = Math.round(film.t0 * FPS), F1 = Math.round(film.t1 * FPS), jpg = (u, f) => { fs.writeFileSync(f + ".tmp", Buffer.from(u.split(",")[1], "base64")); fs.renameSync(f + ".tmp", f); };
const frames = (s) => [Math.round(s.t0 * FPS), Math.round(s.t1 * FPS)], tag = (t) => ({ t0: film.t0, t1: film.t1, tag: t < 117.6 && t >= 114.6 ? [114.6, 117.6] : null });
async function overlayPage(ctx) { const pg = await ctx.newPage(); pg.on("pageerror", (e) => console.log("overlay", String(e))); await pg.goto("http://localhost:8000/film/overlay.html"); await pg.evaluate(() => window.ready); return pg; }
(async () => {
  if (mode === "overlay") {
    const { chromium } = require("playwright"), { serve } = require("./moco_page.cjs"), b = await chromium.launch({ args: ["--no-sandbox", "--force-color-profile=srgb"] }), ctx = await b.newContext(); await ctx.route("**/*", serve); const W = 4;
    await Promise.all(Array.from({ length: W }, async (_, w) => { const pg = await overlayPage(ctx); for (let f = F0 + w; f < F1; f += W) { const n = `${out}/scene/${num(f)}`; jpg(await pg.evaluate(([s, t, m, o]) => compose(s, t, m, o), ["data:image/jpeg;base64," + fs.readFileSync(n + ".jpg").toString("base64"), f / FPS, JSON.parse(fs.readFileSync(n + ".json")), tag(f / FPS)]), `${out}/final/${num(f)}.jpg`); } })); await b.close(); return;
  }
  const { b, pg, logs } = await openMoco({ w: 1920 * SCALE, h: 1080 * SCALE, query: `&at=temple&hour=${film.hour}&season=summer` }), ov = await overlayPage(pg.context());
  console.log("route", await pg.evaluate(async (r) => { window.film = await import("/film/film.js"); return film.load(r); }, ride));
  const grab = (first) => pg.evaluate((a) => { const m = film.draw(a); return [document.querySelector("canvas").toDataURL("image/jpeg", .96), m]; }, first), start = async (s) => { const d = await ov.evaluate((t) => anchor(t), s.t0); console.log(s.id, "starts at", Math.round(d), "m", await pg.evaluate(([a, q]) => film.begin(a, q), [{ ...s, slots: { ...film.slots, ...s.slots } }, d])); };
  if (mode === "still") for (const a of rest) { const t = +a, s = film.shots.find((q) => t >= q.t0 && t < q.t1), n = Math.round(t * FPS) - frames(s)[0]; await start(s); if (n) await pg.evaluate((k) => film.skip(k - 1), n); const [u, m] = await grab(!n); jpg(await ov.evaluate(([q, x, y, o]) => compose(q, x, y, o), [u, t, m, tag(t)]), `${out}/still_${a}.jpg`); console.log(a, m); }
  else for (const s of film.shots) {
    if (rest.length && !rest.includes(s.id)) continue; const [a, z] = frames(s); let f = a; while (f < z && fs.existsSync(`${out}/scene/${num(f)}.json`)) f++; if (f === z) continue;
    await start(s); if (f > a) await pg.evaluate((k) => film.skip(k - 1), f - a); const t0 = Date.now(), g = f; for (; f < z; f++) { const [u, m] = await grab(f === a); jpg(u, `${out}/scene/${num(f)}.jpg`); fs.writeFileSync(`${out}/scene/${num(f)}.json`, JSON.stringify(m)); if ((f - g) % 15 === 14) console.log(s.id, f - a + 1, "/", z - a, ((Date.now() - t0) / 1e3 / (f - g + 1)).toFixed(2), "s per frame"); }
  }
  for (const l of logs) if (!/GL Driver Message/.test(l)) console.log("LOG", l.slice(0, 300)); await b.close();
})().catch((e) => { console.log(e); process.exit(1); });
