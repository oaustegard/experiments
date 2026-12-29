// Writes web/example/: the drawn rider with the saddle 40 mm too low and right, measured by the page itself from the
// clips low, good and front. node test/make_example.cjs   (serve the repo on 8765 first)
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
(async () => {
  const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }), out = path.join(__dirname, "../web/example"), one = async (clip, view) => {
    const p = await b.newPage(); p.on("pageerror", (e) => console.log(clip, e.message)); await p.goto("http://localhost:8765/bike-fit/web/");
    const r = await p.evaluate(async ([clip, view]) => {
      const { Pose, fetchModel } = await import("./js/pose.js"), { analyse } = await import("./js/analyse.js"), pose = await Pose.load(await fetchModel(() => {}, "../models/"), { force: "wasm" }), v = document.body.appendChild(document.createElement("video"));
      const f = await analyse(v, await (await fetch(`../test/clips/${clip}.mp4`)).blob(), pose, { view, crank: 170, roll: 0 }), T = f.flip.t, turn = 60 / f.r.m.cadence, a = T.findIndex((t) => t > turn * .98), n = T.length;
      // one turn is enough here, and 800 px across
      const keep = Array.from({ length: a + 1 }, (_, i) => i + Math.max(0, Math.round((n - a) / 2) - 1)), pics = [], W = 800, c = Object.assign(document.createElement("canvas"), { width: W, height: Math.round(W * f.h / f.w) });
      for (const i of keep) { const im = await createImageBitmap(f.flip.pictures[i]); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); pics.push(await new Promise((ok) => c.toBlob((q) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.readAsDataURL(q); }, "image/jpeg", .72))); }
      const near = (x) => { const w = f.flip.crank[x]; return keep.map((i, k) => [k, Math.abs(((f.flip.crank[i] - w + 540) % 360) - 180)]).reduce((p, q) => (q[1] < p[1] ? q : p))[0]; };
      return { view: { ...f, flip: { t: keep.map((i) => +(T[i] - T[keep[0]]).toFixed(3)), crank: keep.map((i) => f.flip.crank[i]), joints: Object.fromEntries(Object.entries(f.flip.joints).map(([k, q]) => [k, keep.map((i) => q[i])])) }, shots: Object.fromEntries(Object.entries(f.shots).map(([k, i]) => [k, near(i)])) }, pics };
    }, [clip, view]); await p.close(); return r;
  };
  const low = await one("low", "side"), good = await one("good", "side"), front = await one("front", "front");      // one at a time, so that no frame is missed
  for (const [id, label, views] of [["example-before", "Before", { side: low }], ["example-after", "After", { side: good, front }]]) {
    const parts = []; let at = 0; const fit = { label, date: Date.UTC(2026, 11, 29) + (label === "After" ? 1 : 0), kind: "road", crank: 170 };
    for (const [v, r] of Object.entries(views)) { r.view.flip.at = r.pics.map((q) => { const d = Buffer.from(q, "base64"), e = [at, d.length]; parts.push(d); at += d.length; return e; }); fit[v] = r.view; }
    fs.writeFileSync(path.join(out, id + ".bin"), Buffer.concat(parts)); fs.writeFileSync(path.join(out, id + ".json"), JSON.stringify(fit, (_, x) => (typeof x === "number" ? +x.toFixed(3) : x))); console.log(id, at >> 10, "KB", Object.entries(views).map(([v, r]) => `${v}: ${r.pics.length} pictures`).join(", "), JSON.stringify(fit.side.r.m.kneeMax));
  }
  // the picture on the front page
  const p = await b.newPage(); await p.goto("http://localhost:8765/bike-fit/web/"); const hero = await p.evaluate(async () => { const { paint } = await import("./js/draw.js"), v = (await bikeFit.store.get("example-after")).side, n = v.shots.straight, c = Object.assign(document.createElement("canvas"), { width: 720, height: 720 }); await document.fonts.load("600 40px Barlow Condensed"); paint(c.getContext("2d"), await createImageBitmap(v.flip.pictures[n]), v, n, 720); return c.toDataURL("image/jpeg", .8).split(",")[1]; }); fs.writeFileSync(path.join(out, "hero.jpg"), Buffer.from(hero, "base64"));
  await b.close();
})();
