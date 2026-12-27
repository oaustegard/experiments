// Turns a mask into a plant, off the page's thread. knot: a wide spot on a thin part (an ankle on a leg) stays solid when it is
// smaller than this many r squared; 1.2 is about one leaf.
import { signedDistance, splitThin, contours, simplify, area } from './field.js';
import { fill } from './pattern.js';
export function plant({ mask, w, h, r, thin = 0.7, knot = 1.2, zones = null, map = null, ...o }) {
  const look = map && (a => (x, y) => a[Math.min(map.h - 1, y * map.h / h | 0) * map.w + Math.min(map.w - 1, x * map.w / w | 0)]), scale = map ? look(map.scale) : zones ? (x, y) => { let s = 1; for (const z of zones) { const d = Math.hypot(x - z.x, y - z.y) / z.r, t = d >= 1 ? 0 : (1 - d * d) ** 2; s += (z.k - 1) * t; } return s; } : undefined;
  const whole = signedDistance(mask, w, h), rr = (x, y) => thin * r * (scale ? scale(x, y) : 1), cut = splitThin(whole, rr, knot * r * r), wide = signedDistance(cut.wide, w, h);
  const p = fill({ sdf: wide, r, scale, lie: map ? { ang: look(map.ang), sure: look(map.sure) } : null, frame: map?.lines ? { label: look(map.label), lines: map.lines, fine: map.fine ?? 1 } : null, ...o });
  const ink = contours({ w, h, d: cut.thin }, 0.5, .16 * r * r).map(q => simplify(q, .35)).filter(q => q.length > 2 && Math.abs(area(q)) > 1);
  let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (whole.d[y * w + x] > 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  p.box = [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)]; p.ink = ink; return p;
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) onmessage = e => { const { id, job } = e.data; try { const t = performance.now(), p = plant(job); postMessage({ id, p, ms: performance.now() - t }); } catch (err) { postMessage({ id, error: String(err?.stack || err) }); } };
