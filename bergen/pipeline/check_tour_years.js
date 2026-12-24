// Run in the page (bergen.* debug handle), which should be opened in the centre of Bergen. Goes through the tour "Flatøy through the years" stop by stop, or the stops in STOPS_ONLY (from 0), and
// reports whether the year is the right one, the camera or the boat is in place, and nothing is between the camera and the ground.
const B = bergen, G = B.guide, S = B.state, T = S.tours.find((t) => t.id === "years"), wait = (ms) => new Promise((f) => setTimeout(f, ms)), out = [];
for (const n of globalThis.STOPS_ONLY || T.stops.keys()) {
  if (!G.cur) G.start("years", n); else G.go(n); G.toggle(); if (S.tour.value.auto) G.toggle(); for (let i = 0; i < 240 && !S.tour.value?.there; i++) await wait(250); await wait(4000);
  const s = T.stops[n], N = B.nav, c = B.cam.position; out.push({ n, title: s.title, there: !!S.tour.value?.there, year_ok: S.year.value === s.year, ride_ok: (N.ride?.id || null) === (s.ride || null), above_ground_m: Math.round((c.z - B.ground.at(c.x, c.y)) * 10) / 10, at: [c.x, c.y, c.z].map(Math.round) }); await globalThis.shot?.(n);
}
return out;
