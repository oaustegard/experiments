// What the measured numbers are called, what they mean and what to change. No DOM.
import { angle, range, outside } from "./fit.js";

const DEG = 180 / Math.PI;
// domain: the ends of the bar the value is drawn on; slack: how far [below, above] a range still counts as "about right", which
// is no less than the error measured on the drawn riders (results/accuracy.json: every angle but the shoulder reads too large, and the shoulder is too far off to have a range); same: a difference between two recordings smaller than this is not a change
export const SIDE = [
  { key: "kneeMax", name: "Knee, leg straight", unit: "°", domain: [120, 170], slack: [5, 7], same: 2, about: "The knee angle when the leg is straightest, near the bottom of the stroke. A locked leg would be 180°. Saddle height sets it: higher opens the knee." },
  { key: "kneeMin", name: "Knee, most bent", unit: "°", domain: [50, 95], slack: [5, 7], same: 2, about: "The knee angle near the top of the stroke. It opens with a higher saddle or shorter cranks." },
  { key: "kneeAhead", name: "Knee ahead of pedal", unit: " mm", domain: [-80, 80], slack: 20, same: 8, rough: true, about: "With the crank pointing forward, how far the knee is in front of the pedal axle. Minus means behind it. Sliding the saddle back makes it smaller. This one is rough, because the axle is guessed from the shoe." },
  { key: "hipMin", name: "Hip, most closed", unit: "°", domain: [30, 95], slack: [5, 10], same: 3, about: "The angle between back and thigh at the top of the stroke. A higher handlebar or shorter cranks open it." },
  { key: "torso", name: "Back above level", unit: "°", domain: [5, 80], slack: 5, same: 2, about: "The slope of the line from hip to shoulder. 0° is a flat back. Handlebar height and reach set it." },
  { key: "elbow", name: "Elbow", unit: "°", domain: [80, 180], slack: [7, 10], same: 4, about: "A straight arm is 180°. A long reach straightens it." },
  { key: "shoulder", name: "Arm to body", unit: "°", domain: [20, 120], same: 3, about: "The angle at the shoulder between the body and the upper arm. A long reach opens it. It reads about 15° too small, so it has no range here: compare it only with another recording." },
];
export const FRONT = [
  { key: "travelL", of: "travel", name: "Left knee, side to side", unit: " mm", domain: [0, 70], slack: 7, same: 6, about: "How far the left knee moves sideways during one turn." },
  { key: "travelR", of: "travel", name: "Right knee, side to side", unit: " mm", domain: [0, 70], slack: 7, same: 6, about: "How far the right knee moves sideways during one turn." },
  { key: "tiltL", of: "tilt", name: "Left knee path lean", unit: "°", domain: [-12, 14], slack: 1.5, same: 1.5, about: "How far the path of the left knee leans from vertical. Plus means that the knee moves out as it rises." },
  { key: "tiltR", of: "tilt", name: "Right knee path lean", unit: "°", domain: [-12, 14], slack: 1.5, same: 1.5, about: "How far the path of the right knee leans from vertical. Plus means that the knee moves out as it rises." },
];
/** One measure read against its range: { v, range, d (0 inside, else how far out), state: "in" | "edge" | "out" | "none" } */
export function judge(q, v, kind) {
  const r = range(q.of || q.key, kind), d = outside(q.of || q.key, v, kind);
  return { v, range: r, d, state: d === null ? "none" : d === 0 ? "in" : Math.abs(d) <= (Array.isArray(q.slack) ? q.slack[d < 0 ? 0 : 1] : q.slack) ? "edge" : "out" };
}
export const show = (q, v) => (Number.isFinite(v) ? `${Math.round(v)}`.replace("-", "−") + q.unit : "–");
export const verdict = (q, j) => (j.state === "none" ? "" : j.state === "in" ? "in range" : `${Math.max(1, Math.round(Math.abs(j.d)))}${q.unit} ${j.d > 0 ? "above" : "below"}`);

// ---- what if the saddle moved --------------------------------------------------------------------------------------
// The feet stay on the pedals and the hands on the bar, and no bone changes length: the hip goes with the saddle, the
// knee and the shoulder follow. up: mm along a 73 degree seat tube; back: mm along the rails.
const SEAT = 73 / DEG;
const meet = (a, ra, b, rb, side) => {       // where circles around a and b cross; side picks which of the two crossings
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.hypot(dx, dy), ra + rb - 1e-6), u = (ra * ra - rb * rb + d * d) / 2 / d, h = Math.sqrt(Math.max(0, ra * ra - u * u)), n = Math.hypot(dx, dy);
  return [a[0] + dx / n * u - side * dy / n * h, a[1] + dy / n * u + side * dx / n * h];
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), turnOf = (a, b, p) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) || 1;
export function moved(stroke, { up = 0, back = 0 }) {
  const out = stroke.map((s) => {
    const hip = [s.hip[0] - up * Math.cos(SEAT) - back, s.hip[1] - up * Math.sin(SEAT)];
    return { ...s, hip, knee: meet(hip, dist(s.hip, s.knee), s.ankle, dist(s.knee, s.ankle), turnOf(s.hip, s.ankle, s.knee)), shoulder: meet(hip, dist(s.hip, s.shoulder), s.wrist, dist(s.shoulder, s.wrist), turnOf(s.hip, s.wrist, s.shoulder)) };
  });
  for (let i = 0; i < out.length; i++) out[i].elbow = meet(out[i].shoulder, dist(stroke[i].shoulder, stroke[i].elbow), out[i].wrist, dist(stroke[i].elbow, stroke[i].wrist), turnOf(stroke[i].shoulder, stroke[i].wrist, stroke[i].elbow));
  const knee = out.map((s) => angle(s.hip, s.knee, s.ankle)), q = out[out.length / 4], hip = out.map((s) => angle(s.shoulder, s.hip, s.knee));
  return { stroke: out, m: { kneeMax: Math.max(...knee), kneeMin: Math.min(...knee), kneeAhead: q.knee[0] - q.pedal[0], hipMin: Math.min(...hip), torso: out.reduce((a, s) => a + Math.atan2(s.hip[1] - s.shoulder[1], s.shoulder[0] - s.hip[0]) * DEG, 0) / out.length } };
}
/** The move of the saddle (mm) that brings a measure to a target, by halving; null when 60 mm are not enough. */
export function moveFor(stroke, key, target, how) {
  const at = (x) => moved(stroke, { [how]: x }).m[key]; let a = -60, b = 60, fa = at(a) - target, fb = at(b) - target; if (!(fa * fb < 0)) return null;
  for (let i = 0; i < 30; i++) { const c = (a + b) / 2, f = at(c) - target; if (f * fa > 0) { a = c; fa = f; } else b = c; }
  return (a + b) / 2;
}

// ---- advice --------------------------------------------------------------------------------------------------------
const by = (key) => SIDE.find((q) => q.key === key), mm = (x) => `${Math.max(1, Math.round(Math.abs(x)))} mm`;
/** Sentences on what to change, the most useful first. fit: { kind, side: {r}, front: {r} } */
export function advice(fit) {
  const out = [], { kind } = fit, r = fit.side?.r;
  if (r) {
    const j = (k) => judge(by(k), r.m[k], kind), k = j("kneeMax");
    if (k.state === "out" || k.state === "edge") {
      const high = k.d > 0, edge = k.range[high ? 1 : 0], x = moveFor(r.stroke, "kneeMax", edge, "up"), word = high ? "Lower" : "Raise";
      if (k.state === "edge") out.push({ head: `The saddle may be slightly ${high ? "high" : "low"}`, text: `The knee opens to ${Math.round(k.v)}°, ${verdict(by("kneeMax"), k)} the range${x ? `. ${word} the saddle by about ${mm(x)} if it feels ${high ? "like a stretch" : "cramped"}` : ""}.` });
      else out.push({ head: `${word} the saddle`, text: `The knee opens to ${Math.round(k.v)}°. ${x ? `About ${mm(x)} ${high ? "down" : "up"} would bring it to ${edge}°, the nearest end of the range.` : `That is more than 60 mm of saddle height from the range, so check the recording first.`}${x && Math.abs(x) > 12 ? " Go in steps of 10 mm and record again after each." : ""}` });
    }
    const p = j("kneeAhead");
    if (p.state === "out") { const x = moveFor(r.stroke, "kneeAhead", p.range[p.d > 0 ? 1 : 0], "back"), over = x === null || Math.abs(x) > 25; out.push({ head: `Slide the saddle ${p.d > 0 ? "back" : "forward"}`, text: `With the crank forward, the knee is ${mm(p.v)} ${p.v > 0 ? "ahead of" : "behind"} the pedal axle. ${over ? "Try 10 mm" : `Try ${mm(Math.min(10, Math.abs(x)))}`} and record again.${p.d > 0 ? " Moving it back also straightens the leg a little." : ""}` }); }
    const n = j("kneeMin"), h = j("hipMin");
    if (k.state === "in" && n.state === "out" && n.d < 0) out.push({ head: "Shorter cranks may help", text: `Saddle height looks right, but the knee still folds to ${Math.round(n.v)}° at the top of the stroke.` });
    if (h.state === "out" && h.d < 0) out.push({ head: "The hip closes a lot", text: `It folds to ${Math.round(h.v)}° at the top of the stroke. A higher handlebar opens it, and so do shorter cranks.` });
    const e = j("elbow"); if (e.state === "out" && e.d > 0) out.push({ head: "The arms are nearly straight", text: `The elbow is at ${Math.round(e.v)}°. Bend the arms first; if that brings you too far forward, the reach is long, and a shorter stem fixes that.` });
    if (e.state === "out" && e.d < 0) out.push({ head: "The arms are bent a lot", text: `The elbow is at ${Math.round(e.v)}°. If you feel cramped, the reach is short, and a longer stem gives more room.` });
    const t = j("torso"); if (t.state === "out") out.push(t.d < 0 ? { head: "The back is low for this kind of riding", text: `It is ${Math.round(t.v)}° above level. If neck, hands or lower back complain, raise the handlebar.` } : { head: "The back is upright", text: `It is ${Math.round(t.v)}° above level. That is comfortable and slower; a lower handlebar changes it.` });
  }
  const f = fit.front?.r; if (f) for (const s of ["L", "R"]) { const q = FRONT.find((x) => x.key === "travel" + s), j = judge(q, f.m["travel" + s], kind); if (j.state === "out" && j.d > 0) out.push({ head: `The ${s === "L" ? "left" : "right"} knee swings sideways`, text: `It moves ${mm(j.v)} from side to side. Check the cleat on that shoe and that the saddle is not too high.` }); }
  return out;
}
