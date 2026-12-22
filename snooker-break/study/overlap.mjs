// no two balls may start closer than touching, for every break the page offers and for the whole range it lets you set
const SITE = process.env.SITE ?? new URL("../../../oaustegard.github.io", import.meta.url).pathname;
const E = await import(`${SITE}/fun-and-games/snooker-break/engine.js`), { BREAKS } = await import(`${SITE}/fun-and-games/snooker-break/breaks.js`);
const closest = (shot, seed) => { const s = E.setup(shot, { seed, gap: 6e-5 }); let m = 1; for (let i = 0; i < E.N; i++) for (let j = 0; j < i; j++) m = Math.min(m, Math.hypot(s.x[i] - s.x[j], s.y[i] - s.y[j]) - E.D); return m; };
let bad = 0; const say = (name, m) => { const ok = m >= -1e-9; if (!ok) bad++; console.log(ok ? "ok  " : "BAD ", name, "smallest gap", (m * 1e3).toFixed(4), "mm"); };
for (const k in BREAKS) say(BREAKS[k].name, Math.min(...Array.from({ length: 50 }, (_, i) => closest(BREAKS[k].shot, i + 1))));
let m = 1; for (let dy = -0.3; dy <= 0.3; dy += 0.001) m = Math.min(m, closest({ y0: E.W / 2 + E.placeWhite(dy), aim: 0, v: 3, side: 0, vert: 0 }, 3)); say("every allowed place", m); process.exit(bad ? 1 : 0);
