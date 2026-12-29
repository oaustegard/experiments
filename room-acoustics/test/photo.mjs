// Room size from a photo's corners: made-up cameras, where the answer is known exactly, and the photos of the measured rooms, whose
// corners were marked by eye (the photos themselves are in the dataset's reports, study/fetch.py).
//   node --experimental-default-type=module test/photo.mjs
import { focal35, wallFromCorners } from "../web/js/photo.js";
let seed = 3; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
function shot({ W, H, D, cam, height, yaw, pitch, roll, mm, w = 4032, h = 3024 }) {       // camera D from the wall, cam from its left end
  const f = mm / 43.27 * Math.hypot(w, h);
  return [[0, H], [W, H], [W, 0], [0, 0]].map(([x, y]) => { let X = x - cam, Y = height - y, Z = D; [X, Z] = [Math.cos(yaw) * X - Math.sin(yaw) * Z, Math.sin(yaw) * X + Math.cos(yaw) * Z]; [Y, Z] = [Math.cos(pitch) * Y - Math.sin(pitch) * Z, Math.sin(pitch) * Y + Math.cos(pitch) * Z]; [X, Y] = [Math.cos(roll) * X - Math.sin(roll) * Y, Math.sin(roll) * X + Math.cos(roll) * Y]; return [w / 2 + f * X / Z, h / 2 + f * Y / Z]; });
}
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length); let pass = true; const line = (ok, t) => { pass &&= ok; console.log(ok ? "ok  " : "FAIL", t); };
const exact = [], marked = [], said = []; for (let i = 0; i < 300; i++) {
  const r = { W: 3 + 3 * rnd(), H: 2.3 + 0.7 * rnd(), D: 3 + 4 * rnd(), height: 1.2 + 0.5 * rnd(), yaw: 0.5 * (rnd() - 0.5), pitch: 0.3 * (rnd() - 0.5), roll: 0.08 * (rnd() - 0.5), mm: 26 }; r.cam = r.W * (0.3 + 0.4 * rnd());
  const c = shot(r), a = { width: 4032, height: 3024, known: { side: "height", metres: r.H } }, e = wallFromCorners({ ...a, corners: c, mm: 26 }), n = wallFromCorners({ ...a, corners: c.map((p) => p.map((v) => v + 0.003 * 5040 * gauss())), mm: 26 * Math.exp(0.05 * gauss()) });
  exact.push(e.width / r.W - 1, e.distance / r.D - 1); marked.push([n.width / r.W - 1, n.distance / r.D - 1]); said.push([n.error.width, n.error.distance]);
}
line(rms(exact) < 1e-3, `300 made-up rooms, exact corners and lens: rms error ${(100 * rms(exact)).toFixed(4)}%`);
const [w, d] = [0, 1].map((k) => rms(marked.map((m) => m[k]))), [sw, sd] = [0, 1].map((k) => rms(said.map((m) => m[k])));
line(w < 1.4 * sw && d < 1.4 * sd && w > sw / 1.6 && d > sd / 1.6, `marks off by 15 pixels, lens by 5%: width off by ${(100 * w).toFixed(1)}% (the page expects ${(100 * sw).toFixed(1)}%), distance by ${(100 * d).toFixed(1)}% (${(100 * sd).toFixed(1)}%)`);
const PHOTOS = [   // marked on copies 1400 (VR Lab) and 681 (Room B) pixels wide
  { name: "VR Lab 0", size: [1400, 1016], mm: 27.2, H: 3.03, W: [8.12, 6.98], corners: [[134, 343], [1367, 274], [1363, 897], [126, 744]] },
  { name: "Room B", size: [681, 511], mm: 30, H: 2.3, W: [4.16, 6.46], corners: [[115.5, 72.3], [592.5, 75], [585.3, 366.4], [118.3, 359]] },   // behind curtains: where the edges would meet
  // MoGe-2 reads the same proportions from this photo as the corners do (results/photo_planes.json), so the published size is what differs
  { name: "VR Lab 1", size: [1400, 1016], mm: 27.2, H: 3.03, W: [6.98, 8.12], corners: [[264, 97], [1397, 0], [1368, 546], [298, 531]] },
];
const off = []; for (const p of PHOTOS) { const r = wallFromCorners({ corners: p.corners, width: p.size[0], height: p.size[1], mm: p.mm, known: { side: "height", metres: p.H } }); console.log(`     ${p.name}: ${r.width.toFixed(2)} m wide (+/- ${(100 * r.error.width).toFixed(1)}%), the room's walls are ${p.W.join(" and ")} m; camera ${r.distance.toFixed(2)} m away (+/- ${(100 * r.error.distance).toFixed(0)}%), lens ${r.focal.toFixed(1)} mm, misfit ${r.miss.toFixed(2)}`); off.push(Math.min(...p.W.map((v) => Math.abs(r.width / v - 1)))); }
line(off[0] < 0.02 && off[2] < 0.02 && off[1] < 0.12, `width of the wall in ${off.length} real photos: off by ${off.map((v) => (100 * v).toFixed(1) + "%").join(", ")}`);
if (process.argv[2]) { const fs = await import("node:fs"), b = fs.readFileSync(process.argv[2]); console.log("     EXIF focal length", focal35(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))); }
process.exit(pass ? 0 : 1);
