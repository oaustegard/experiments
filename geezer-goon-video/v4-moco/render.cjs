// node render.cjs RIDE.json OUTDIR scene [shot ...]          draw the 3D frames. Resumes, and several can run side by side: each takes the next free shot
// node render.cjs RIDE.json OUTDIR still SECONDS ...          single composed frames; SCALE=.5 for half size, RAW=1 without the overlay, SHOTS=file for another shot list
// node render.cjs RIDE.json OUTDIR survey [shot ...]         check every camera move for trunks and lamp posts in the way, without drawing
// node render.cjs RIDE.json OUTDIR overlay [FROM TO]         lay lyrics, speedometer and map over the 3D frames, and draw v2's other scenes in between
const fs = require("fs"), path = require("path"), { openMoco, PATCH, HERE } = require("./moco_page.cjs");
const [ridef, out, mode, ...rest] = process.argv.slice(2), ride = JSON.parse(fs.readFileSync(ridef)), film = JSON.parse(fs.readFileSync(process.env.SHOTS || path.join(HERE, "shots.json"))), SCALE = +(process.env.SCALE || 1), FPS = film.fps, END = 7477;
fs.mkdirSync(out + "/scene", { recursive: true }); fs.mkdirSync(out + "/final", { recursive: true });
PATCH["js/main.js"] = [["summer: [5, 21, -240]", "summer: [8, 9, -240]"],              // 9 September
  ["frames % 3 === 0 || dtFix)", "frames % 3 === 0 || dtFix < 1e-3)"]];                 // the shadows between 85 and 420 m are redrawn every third frame
// Jerseys, bikes, helmets and faces of the riders named in the song, after CAST in v2/web/rider.js, and 31 more to make 38 with "me".
const [KIT, FACES] = fs.readFileSync(path.join(HERE, "field.txt"), "utf8").split("\n");
PATCH["js/peloton.js"] = [
  ["[[0xd8402f, 0x20262c, 0xf0efe9], [0xf2b632, 0x2d5fa8, 0x23272b], [0x2b8c86, 0xe8e6df, 0x2b8c86], [0xe9e6de, 0xc23b2e, 0xc23b2e], [0x6b4a9c, 0x3b3f45, 0xf0efe9]]", "[[0x2a9d8f, 0xcfd4dc, 0x262626], [0xf4a261, 0xf4a261, 0xe63946], [0xe63946, 0xe63946, 0xffffff], [0xffd23f, 0xffd23f, 0x1b1b1b], [0x8e44ad, 0x3b3f45, 0xf0efe9], " + KIT + "]"],
  ["{ shape: 1, skin: 0xe2b598, hair: 0x6b4423 }, { shape: .1, skin: 0x8a5a3c, hair: 0x14100e }, { shape: .9, skin: 0xc8946f }, { shape: 0, skin: 0xe0b091, hair: 0x8a8580 }]", "{ shape: 0, skin: 0xf0c4a0, hair: 0x8a8a8a }, { shape: 0, skin: 0xe0ac86, hair: 0x3a2a1a }, { shape: 0, skin: 0xb98056, hair: 0x1b1b1b }, { shape: 0, skin: 0xe0b091, hair: 0x8a8580 }, " + FACES + "]"],
  ["[{ shape: 0, skin: 0xd8a688 }", "[{ shape: 0, skin: 0xc98f63, hair: 0x1b1b1b }"],
  ["const PLACES = [10.2, 6.6, 13.8, 17.4, 21, -9];", "const PLACES = Array.from({ length: 37 }, (_, i) => -4 * i);"], ["beat: .93 + i * .029", "beat: .93 + i * .37 % 1 * .16"]];
PATCH["js/ride.js"] = [['embody(new Cyclist("road"), "road", {},', 'embody(new Cyclist("road", { paint: 0x6b7f3a, top: 0x1d6fb8, helmet: 0xf4f4f4, trim: 0x2a2a2a }), "road", { top: 0x1d6fb8, skin: 0xe8b894, hair: 0x5a3b24 },']];
const num = (f) => String(f).padStart(5, "0"), jpg = (u, f) => { fs.writeFileSync(f + ".tmp", Buffer.from(u.split(",")[1], "base64")); fs.renameSync(f + ".tmp", f); };
const frames = (s) => [Math.round(s.t0 * FPS), Math.round(s.t1 * FPS)], shotAt = (f) => film.shots.find((s) => f >= frames(s)[0] && f < frames(s)[1]);
async function overlayPage(ctx) { const pg = await ctx.newPage(); pg.on("pageerror", (e) => console.log("overlay", String(e))); await pg.goto("http://localhost:8000/film/overlay.html"); await pg.evaluate(() => window.ready); return pg; }
const compose = async (pg, f, src, m) => pg.evaluate(([a, b, c, d]) => compose(a, b, c, d), [src, f / FPS, m, shotAt(f)?.id || null]);
const alive = (p) => { try { process.kill(p, 0); return true; } catch { return false; } };
function claim(id) { const f = `${out}/scene/${id}.claim`; try { if (fs.existsSync(f) && !alive(+fs.readFileSync(f, "utf8"))) fs.unlinkSync(f); fs.writeFileSync(f, String(process.pid), { flag: "wx" }); return true; } catch { return false; } }
(async () => {
  if (mode === "overlay") {
    const { chromium } = require("playwright"), { serve } = require("./moco_page.cjs"), b = await chromium.launch({ args: ["--no-sandbox", "--force-color-profile=srgb"] }), ctx = await b.newContext(); await ctx.route("**/*", serve); const N = 4, F0 = +(rest[0] ?? 0), F1 = +(rest[1] ?? END); let done = 0; const t0 = Date.now();
    await Promise.all(Array.from({ length: N }, async (_, w) => { const pg = await overlayPage(ctx); for (let f = F0 + w; f < F1; f += N) { const n = `${out}/scene/${num(f)}`, to = `${out}/final/${num(f)}.jpg`; if (shotAt(f)) { if (!fs.existsSync(n + ".json")) continue; jpg(await compose(pg, f, "data:image/jpeg;base64," + fs.readFileSync(n + ".jpg").toString("base64"), JSON.parse(fs.readFileSync(n + ".json"))), to); } else jpg(await compose(pg, f, null, null), to); if (++done % 300 === 0) console.log(done, ((Date.now() - t0) / 1e3 / done).toFixed(2), "s per frame"); } })); await b.close(); return;
  }
  const { b, pg, logs } = await openMoco({ w: 1920 * SCALE, h: 1080 * SCALE, query: "&at=temple&hour=19&season=summer" }), ov = mode === "still" ? await overlayPage(pg.context()) : null;
  await pg.evaluate(async (q) => { window.film = await import("/film/film.js"); await film.init(); moco.tier(+(q || 3)); }, process.env.TIER);
  const grab = (first) => pg.evaluate((a) => { const m = film.draw(a); return [document.querySelector("canvas").toDataURL("image/jpeg", .96), m]; }, first), start = async (s) => console.log(JSON.stringify(await pg.evaluate(([a, r]) => film.begin(a, r), [s, ride[s.id]])));
  if (mode === "still") { for (const a of rest) { const f = Math.round(+a * FPS), s = shotAt(f), n = f - frames(s)[0]; await start(s); if (n) await pg.evaluate((k) => film.skip(k - 1), n); const t = Date.now(), [u, m] = await grab(!n); jpg(process.env.RAW ? u : await compose(ov, f, u, m), `${out}/still_${String(a).padStart(6, "0")}.jpg`); console.log(a, s.id, Date.now() - t, "ms", await pg.evaluate(() => (moco.pf.tris / 1e6).toFixed(2) + " M triangles")); } }
  else if (mode === "survey") { for (const s of film.shots) if (!rest.length || rest.includes(s.id)) { await start(s); console.log("   ", JSON.stringify(await pg.evaluate((n) => film.survey(n), frames(s)[1] - frames(s)[0]))); } }
  else for (const s of film.shots) {
    if (rest.length && !rest.includes(s.id)) continue; const [a, z] = frames(s); let f = a; while (f < z && fs.existsSync(`${out}/scene/${num(f)}.json`)) f++; if (f === z || !claim(s.id)) continue;
    await start(s); if (f > a) await pg.evaluate((k) => film.skip(k - 1), f - a); const t0 = Date.now(), g = f; for (; f < z; f++) { const [u, m] = await grab(f === a); jpg(u, `${out}/scene/${num(f)}.jpg`); fs.writeFileSync(`${out}/scene/${num(f)}.json`, JSON.stringify(m)); if ((f - g) % 30 === 29) console.log(s.id, f - a + 1, "/", z - a, ((Date.now() - t0) / 1e3 / (f - g + 1)).toFixed(2), "s per frame"); }
  }
  for (const l of logs) if (!/GL Driver Message/.test(l)) console.log("LOG", l.slice(0, 300)); await b.close();
})().catch((e) => { console.log(e); process.exit(1); });
