// Run in the page (bergen.* debug handle). Follows every timetabled boat at Flatøy through whole rounds, in the years of BOATS_ONLY or in all, 0 being today. Counts the times when a part of the
// hull is over land, and finds how close two hulls come to each other: `hulls_m` is the smallest gap at any time. Then boards every boat ride from the centre of Bergen, 15 km away, and looks
// whether the ride and the year are kept and how far the camera is from the boat.
const B = bergen, S = B.state, N = B.nav, r1 = (v) => Math.round(v * 10) / 10, out = {}, gcd = (a, b) => b ? gcd(b, a % b) : a, wait = (ms) => new Promise((f) => setTimeout(f, ms)), K = [-.45, -.3, -.15, 0, .15, .3, .45];
S.real.value = S.live.value = false; N.mode = "fly"; N.tween = null; N.p.set(-2300, 15500, 90); if (!B.north) await B.fetchNorth();
for (const y of globalThis.BOATS_ONLY || [1931, 1947, 1984, 0]) {
  if (y) await B.setYear(y); const q = B.north, F = q.ferries, o = out[y || "today"] = { boats: {} }, D = 10, T = [];
  for (const s of F.list) {
    const n = Math.round(s.round / D), P = []; let land = 0, points = 0;
    for (let i = 0; i < n * 5; i++) { const p = s.at(i * s.round / n / 5 - s.start, {}), c = Math.cos(p.a), d = Math.sin(p.a); for (const k of K) { const x = p.x + c * s.L * k, z = p.y + d * s.L * k; points++; if (q.ground.idx(x, z) >= 0 && q.ground.isLand(x, z)) land++; } if (i % 5 === 0) P.push(K.map((k) => [p.x + c * s.L * k, p.y + d * s.L * k])); }
    T.push({ s, n, P, i0: Math.round(s.start / D) }); o.boats[s.id] = { round_s: Math.round(s.round), calls: [...new Set(s.legs.map((g) => g.at0).filter(Boolean))], points, over_land: land };
  }
  let best = [1e9];
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const a = T[i], b = T[j], m = a.n * b.n / gcd(a.n, b.n); for (let t = 0; t < m; t++) { const p = a.P[(t + a.i0) % a.n], r = b.P[(t + b.i0) % b.n]; if (Math.hypot(p[3][0] - r[3][0], p[3][1] - r[3][1]) > best[0] + 90) continue; for (const u of p) for (const v of r) { const d = Math.hypot(u[0] - v[0], u[1] - v[1]) - (a.s.B + b.s.B) / 2; if (d < best[0]) best = [d, a.s.id, b.s.id]; } } }
  if (T.length > 1) o.hulls_m = [r1(best[0]), best[1], best[2]]; o.over_land = Object.values(o.boats).reduce((a, s) => a + s.over_land, 0);
  o.boarding = {}; for (const r of B.rides.filter((k) => k.boat && k.year === y)) {
    if (N.ride) N.leave(true); N.mode = "fly"; N.tween = null; N.p.set(0, 500, 200); await wait(700); N.board(r); for (let i = 0; i < 160 && !(N.ride?.id === r.id && B.north?.ferries?.get(r.boat)); i++) await wait(250); await wait(1200);
    const v = B.north?.ferries?.get(r.boat)?.view; o.boarding[r.id] = { aboard: N.ride?.id === r.id, year_kept: S.year.value === y, camera_m: v ? r1(Math.hypot(B.cam.position.x - v.x, B.cam.position.y - v.y)) : null };
  } if (N.ride) N.leave(true);
}
return out;
