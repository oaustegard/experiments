// Run in the page (bergen.* debug handle). Shows Flatøy in every year. In each, compares the ground a walker stands on with the drawn ground, looks for trees and boats out of place,
// and starts a ride on each bike. Then does what should bring back today: a place that came later, a tour, and flying far away. Counts the shapes on the graphics card before and after.
// YEARS_ONLY may hold a list of years, or [] for the last part alone.
const B = bergen, S = B.state, N = B.nav, wait = (ms) => new Promise((f) => setTimeout(f, ms)), r2 = (v) => Math.round(v * 100) / 100, out = { years: {} }, until = async (f, s = 40) => { for (let i = 0; i < s * 4 && !f(); i++) await wait(250); return !!f(); };
S.real.value = S.live.value = false; S.weather.value = 0; S.season.value = "summer"; S.relight(); N.mode = "fly"; N.tween = null; N.p.set(-2300, 15500, 90);
for (const y of globalThis.YEARS_ONLY || [1931, 1947, 1984, 1996]) {
  const ok = await B.setYear(y), q = B.north, g = q.ground, o = out.years[y] = { shown: ok && q.year === y }, d = [], b = g.m.core.box;
  for (const t of q.tiles) for (let i = 0; i < t.p.length; i += 20) { const x = t.p[i] * t.s + t.x, y1 = t.p[i + 1] * t.s + t.y, z = t.p[i + 2] * t.s + t.z; if (x < b[0] + 3 || x > b[2] - 3 || y1 < b[1] + 3 || y1 > b[3] - 3 || z < .4) continue; d.push([Math.abs(z - g.at(x, y1)), x, y1, z]); }
  d.sort((a, b) => a[0] - b[0]); const at = (k) => r2(d[Math.floor((d.length - 1) * k)][0]); o.drawn_ground_off_m = { points: d.length, median: at(.5), p99: at(.99), over_1_m: d.filter((e) => e[0] > 1).length, worst: d.slice(-3).map((e) => e.map(r2)) };
  const T = q.trees.cells.flatMap((c) => c.far.geometry.attributes.tA.array.length ? [c.far.geometry.attributes.tA.array] : []); let n = 0, wet = 0, up = 0; for (const a of T) for (let i = 0; i < a.length; i += 4) { if (a[i] < b[0] + 2 || a[i] > b[2] - 2 || a[i + 1] < b[1] + 2 || a[i + 1] > b[3] - 2) continue; n++; if (!g.isLand(a[i], a[i + 1])) wet++; else if (Math.abs(a[i + 2] - g.at(a[i], a[i + 1])) > 1.5) up++; } o.trees = { checked: n, in_the_sea: wet, off_the_ground: up };
  o.boats_on_land = q.S.boats.filter((e) => g.isLand(e[0], e[1])).length; o.roads = q.S.roads.length;
  for (const bike of ["mtb", "road"]) { S.bike.value = bike; N.mode = "fly"; N.p.set(-2380, 15600, 40); await S.glide(); await until(() => N.ride?.run, 8); const h = N.ride?.run; o[bike] = h ? { year_kept: S.year.value === y, above_ground_m: r2(h.z - g.at(h.x, h.y)) } : null; if (N.ride) N.leave(true); }
}
if (!globalThis.YEARS_ONLY?.length) {
  const today = () => !B.past && S.year.value === 0; await B.setYear(1931); N.p.set(-2300, 15500, 90); await wait(500); const m = B.R.info.memory.geometries;
  for (const y of [1984, 1931, 1984, 1931]) await B.setYear(y); await wait(1500); out.shapes = { before: m, after_four_changes: B.R.info.memory.geometries };
  N.place("nordhordlandsbrua"); out.place_from_1994 = { today: await until(today), message: (await until(() => /1994/.test(S.toast.value)), S.toast.value) }; await B.setYear(1931); N.place("flatoy"); await wait(1500); out.place_without_a_date = { year_kept: S.year.value === 1931 };
  B.guide.start("flatoy"); out.tour = { today: await until(today) }; B.guide.end(); await B.setYear(1947); N.mode = "fly"; N.tween = null; N.p.set(0, 500, 200); out.far_away = { today: await until(today), message: (await until(() => /only/.test(S.toast.value), 8), S.toast.value) };
  N.p.set(-2300, 15500, 90); out.back = { today: await until(() => B.north?.year === 0 && B.north.store.awake) };
}
return out;
