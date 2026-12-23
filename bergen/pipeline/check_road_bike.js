// Run in the page (bergen.* debug handle). Picks the road bike at a dozen places and rides for three minutes from each: 60 s with W alone, 60 s with the pilot also steering at random,
// and 60 s with it dragging the view at random. Every 2 m the distance to the road is read from the whole picture of the ground, apart from the pieces of it that the bike itself reads.
// PLACES_ONLY may hold a list of place ids.
if (!bergen.north) await bergen.fetchNorth();
const { hill, nav, state, ground, region } = bergen, out = {}, r1 = (v) => Math.round(v * 10) / 10, wait = (ms = 0) => new Promise((f) => setTimeout(f, ms)), find = hill.under.find, pics = new Map();
state.real.value = state.live.value = false; state.weather.value = 0; state.season.value = "summer"; state.relight(); state.paused.value = false; const why = []; { const f = hill.tumble; hill.tumble = function (w) { if (!this.fall) why.push([w, r1(this.x), r1(this.y), r1(this.z)]); f.call(this, w); }; } let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
// metres outside the kerb: 0 on the road or a bridge that carries one, 5.3 at the most
const outside = async (x, y, z) => { if (ground.lane(x, y, z) !== null) return 0; const q = find(x, y); if (!q?.pic) return null; let P = pics.get(q.pic); if (!P) { const b = await createImageBitmap(q.pic instanceof Blob ? q.pic : await (await fetch(q.pic)).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" }), c = new OffscreenCanvas(q.n, q.n).getContext("2d"); c.drawImage(b, 0, 0); const d = c.getImageData(0, 0, q.n, q.n).data; P = new Uint8Array(q.n * q.n); for (let i = 0; i < P.length; i++) P[i] = d[i * 4]; pics.set(q.pic, P); }
  const k = q.n / q.size, u = Math.max(0, Math.min(q.n - 1.01, (x - q.x) * k - .5)), v = Math.max(0, Math.min(q.n - 1.01, (q.y - y) * k - .5)), c = u | 0, r = v | 0, f = u - c, g = v - r, i = r * q.n + c; return Math.max(0, -(((P[i] * (1 - f) + P[i + 1] * f) * (1 - g) + (P[i + q.n] * (1 - f) + P[i + q.n + 1] * f) * g) - 128) / 24); };
for (const id of globalThis.PLACES_ONLY || ["vagen", "bryggen", "torget", "floyen", "ulriken", "sandviken", "nordhordlandsbrua", "nhb-walk", "haoytoppen", "knarvik", "manger", "mongstad"]) {
  nav.place(id, true); for (let i = 0; i < 3000 && nav.at !== id; i++) await wait(10); const from = nav.p.clone(); await region.settle(from, 1500); state.bike.value = "road"; await state.glide(); for (let i = 0; i < 3000 && nav.ride?.id !== "free"; i++) await wait(10);
  const o = out[id] = { kind: hill.run && hill.kind(), start_m_from_view: Math.round(Math.hypot(hill.x - from.x, hill.y - from.y)), z: r1(hill.z) }; if (!hill.run) { o.said = state.toast.value; continue; } o.start_outside_m = r1(await outside(hill.x, hill.y, hill.z));
  for (const how of ["straight", "steer", "drag"]) {
    const far0 = hill.far; let worst = 0, n = 0, over = 0, still = 0, at = [hill.x, hill.y], jump = 0, set = [hill.x, hill.y], bad = null, push = 0, top = 0; nav.keys.add("KeyW");
    for (let i = 0; i < 3600; i++) {
      if (how === "steer" && i % 90 === 0) push = rnd() < .5 ? 0 : rnd() * 2 - 1; nav.stick = [how === "steer" ? push : 0, 0]; if (how === "drag" && i % 150 === 0) nav.yaw += (rnd() - .5) * 2.6;
      const x = hill.x, y = hill.y; hill.update(1 / 60); const v = Math.hypot(hill.vx, hill.vy); top = Math.max(top, v); jump = Math.max(jump, Math.hypot(hill.x - x, hill.y - y) - v / 60); if (v < .5) still++;
      if (Math.hypot(hill.x - at[0], hill.y - at[1]) > 2) { at = [hill.x, hill.y]; const s = await outside(...at, hill.z); if (s !== null) { n++; if (s > 1) over++; if (s > worst) { worst = s; bad = [...at, hill.z].map(r1); } } }
      if (i % 10 === 0 || hill.streets.busy) { await wait(); while (hill.streets.busy) await wait(2); } if (Math.hypot(hill.x - set[0], hill.y - set[1]) > 250) { set = [hill.x, hill.y]; await region.settle({ x: hill.x, y: hill.y, z: hill.z }, 900); }
    }
    nav.keys.clear(); nav.stick = [0, 0]; o[how] = { m: Math.round(hill.far - far0), ...(why.length ? { fell: why.splice(0) } : {}), top_kmh: Math.round(top * 3.6), still_s: r1(still / 60), jump_m: r1(jump), outside_m: Math.round(worst * 100) / 100, over_1_m: r1(over / n * 100) + "%", worst_at: bad };
  }
}
nav.leave(true); return JSON.stringify(out, null, 1);
