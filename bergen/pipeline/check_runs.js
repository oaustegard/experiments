// Run in the page (bergen.* debug handle), in snow with the ground north fetched. A simple pilot goes down the groomed runs on skis and on a snowboard, and what stands on or over them is measured.
// Another follows the marked path down Håøy on skis, a snowboard and the mountain bike. The road bike has check_road_bike.js. Last, a rider sets off from every top and holds W for ten seconds, on skis and on a mountain bike.
if (!bergen.north) await bergen.fetchNorth();
const { hill, nav, state, M, ground, region, T } = bergen, out = {}, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), cabins = [];
for (let t = 0; t < 480; t += .5) { M.cable.update(t); for (const q of M.cable.q) cabins.push([q.x, q.y, q.z]); }
const tops = hill.runs.filter((r) => r.p && !Array.isArray(r.p[0])), path = hill.runs.find((r) => r.wild && !tops.includes(r)), beat = () => new Promise((f) => setTimeout(f, 0)), dress = (g) => { const snow = g === "ski" || g === "board"; state.real.value = false; state.weather.value = snow ? 3 : 0; state.season.value = snow ? "winter" : "summer"; state[snow ? "gear" : "bike"].value = g; state.relight(); };
dress("ski");
for (const r of hill.runs.filter((r) => r.p && !r.wild && !tops.includes(r))) {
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
const W = out[path.id] = {};
for (const gear of ["ski", "board", "mtb"]) {
  dress(gear); await hill.start(path.id); nav.ride = { id: path.id, run: hill }; const h = hill, L = h.made.get(path.id), K = nav.keys; let t = 0, off = 0;
  for (; t < 500 && !h.done; t += 1 / 60) {
    const f = L.find(h.x, h.y, true), v = Math.hypot(h.vx, h.vy), j = Math.min(L.n - 1, f.i + 3 + Math.round(v * .45)), d = wrap(Math.atan2(L.Y[j] - h.y, L.X[j] - h.x) - (v > 1 ? Math.atan2(h.vy, h.vx) : h.h)); let bend = 0; for (let q = 4; q < 14; q++) { const a = Math.min(L.n - 2, f.i + q); bend = Math.max(bend, Math.abs(Math.atan2(L.ty[a] * L.tx[f.i] - L.tx[a] * L.ty[f.i], L.tx[a] * L.tx[f.i] + L.ty[a] * L.ty[f.i]))); }
    const most = bend > .7 ? 4.5 : 9; K.clear(); if (Math.abs(d) > .06) K.add(d > 0 ? "KeyA" : "KeyD"); if (v > most) K.add("KeyS"); else if (v < most * .7) K.add("KeyW"); h.update(1 / 60); off = Math.max(off, f.d);
  }
  K.clear(); W[gear] = { finished: !!h.done, s: +(h.done?.time ?? t).toFixed(1), top_kmh: Math.round(h.top * 3.6), falls: h.falls, off_the_path_m: +off.toFixed(1) }; await beat();
}
W.boards = hill.made.get(path.id).turns.length; const go = { tops: tops.length, short: [], falls: {}, worst: [] };
for (const r of tops) { await region.settle({ x: r.p[0], y: r.p[1], z: r.p[2] }, 700); for (const gear of ["ski", "mtb"]) { dress(gear); await hill.start(r.id); nav.ride = { id: r.id, run: hill }; const h = hill, x = h.x, y = h.y, z = h.z; nav.keys.add("KeyW"); for (let i = 0; i < 600; i++) h.update(1 / 60); nav.keys.clear(); const m = Math.hypot(h.x - x, h.y - y); if (m < 40 || Math.abs(z - r.p[2]) > 3) go.short.push([r.name, gear, Math.round(m), +(z - r.p[2]).toFixed(1)]); go.falls[gear] = (go.falls[gear] || 0) + h.falls; if (h.falls > 1) go.worst.push([r.name, h.kind(), h.falls]); } await beat(); }
out.tops = go; nav.ride = null; hill.stop(); return JSON.stringify(out, null, 1);
