// Run in the page (bergen.* debug handle), in snow with the ground north fetched: a simple pilot goes down every run on skis and on a snowboard, and what stands on or over the run is measured.
if (!bergen.north) await bergen.fetchNorth();
const { hill, nav, state, M, ground, T } = bergen, out = {}, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), cabins = [];
for (let t = 0; t < 480; t += .5) { M.cable.update(t); for (const q of M.cable.q) cabins.push([q.x, q.y, q.z]); }
for (const r of hill.runs) {
  const o = out[r.id] = {};
  for (const gear of ["ski", "board"]) {
    state.gear.value = gear; await hill.start(r.id); nav.ride = { id: r.id, run: hill }; const d = hill, P = d.run.piste; let t = 0, off = 0, sunk = 0, low = 1e9, slow = 0;
    while (!d.done && t < 400) {
      const h = P.find(d.x, d.y, true), v = Math.hypot(d.vx, d.vy), k = Math.min(P.n - 1, h.i + Math.round(5 + v * .55)), dir = v > .3 ? Math.atan2(d.vy, d.vx) : d.h, e = wrap(Math.atan2(P.Y[k] - d.y, P.X[k] - d.x) - dir); nav.stick = [Math.max(-1, Math.min(1, -e * 3)), 0]; nav.lift = 0; d.update(1 / 60); t += 1 / 60;
      off = Math.max(off, P.edge(d.x, d.y)); low = Math.min(low, d.z - d.height(d.x, d.y)); if (v * 3.6 < 12 && t > 6) slow += 1 / 60;
    }
    nav.stick = [0, 0]; o[gear] = { finished: !!d.done, s: +(d.done?.time ?? t).toFixed(1), top_kmh: Math.round(d.top * 3.6), falls: d.falls, beyond_edge_m: +off.toFixed(1), under_snow_m: +(-low).toFixed(3), below_12_kmh_s: +slow.toFixed(1) };
  }
  // across the run every 2 m: buildings and water on it, how far the outermost edge lies under the ground it has to meet, and the cabins of the cable car above it
  const P = hill.run.piste; let house = 0, wet = 0, gap = -1e9, cab = 1e9; for (let i = 0; i < P.n; i++) for (const c of [0, 3, 4, 5, 6, 7, 10]) { const v = i * 11 + c, x = P.X[i] - P.ty[i] * P.O[v], y = P.Y[i] + P.tx[i] * P.O[v]; if (c === 0 || c === 10) { gap = Math.max(gap, P.Z[v] - hill.drawn(x, y)); continue; } if (!ground.isLand(x, y)) wet++; else if (ground.step(x, y, P.Z[v]) === null) { house++; (o.where ||= []).push([i * 2, +P.O[v].toFixed(1)]); } }
  for (const [x, y, z] of cabins) if (P.edge(x, y) < 2) { P.find(x, y); cab = Math.min(cab, z - P.zc[P.hit.i]); } else P.hit.i = 0;
  Object.assign(o, { buildings_on_run: house, water_on_run: wet, rim_above_ground_m: +gap.toFixed(2), cabin_above_run_m: cab < 1e9 ? +cab.toFixed(1) : null, steepest: +Math.max(...Array.from({ length: P.n }, (_, i) => P.slope(i))).toFixed(2), jumps: P.kick.length });
}
nav.ride = null; hill.stop(); return JSON.stringify(out, null, 1);
