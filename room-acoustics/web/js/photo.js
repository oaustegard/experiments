// Room size from one photo: the four corners of the far wall, one real length, and the camera's focal length.
// The far wall is a rectangle seen by a pinhole camera, so its corners give its proportions and the camera's distance from it. The
// room's length is that distance plus the gap between the camera and the wall behind it.
import { solve } from "./acoustics.js";

/** the focal length in the file's EXIF data as 35 mm equivalent, or null */
export function focal35(buffer) {
  const v = new DataView(buffer); if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  for (let o = 2; o + 10 < v.byteLength;) {
    const tag = v.getUint16(o), size = v.getUint16(o + 2); if ((tag & 0xff00) !== 0xff00 || tag === 0xffda) return null;
    if (tag === 0xffe1 && v.getUint32(o + 4) === 0x45786966) {
      const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = (p) => v.getUint16(t + p, le), u32 = (p) => v.getUint32(t + p, le), end = v.byteLength - t;
      const dir = (p) => { const m = new Map(); if (p + 2 > end) return m; const n = u16(p); for (let i = 0; i < n && p + 14 + 12 * i <= end; i++) { const e = p + 2 + 12 * i; m.set(u16(e), e); } return m; };
      const ifd = dir(u32(4)), sub = ifd.get(0x8769); if (sub === undefined) return null; const f = dir(u32(sub + 8)).get(0xa405); if (f === undefined) return null; const mm = u16(f + 8); return mm >= 8 && mm <= 200 ? mm : null;
    }
    o += 2 + size;
  }
  return null;
}
/**
 * corners: [top left, top right, bottom right, bottom left] in pixels of a width x height image. mm: 35 mm equivalent focal length.
 * known: { side: "height" | "width", metres }. Returns { width, height, distance, focal, error: { width, height, distance }, miss } in metres,
 * error as one standard deviation relative to the value, from `slip` (how far a mark is off, as a share of the image's diagonal) and `lens`
 * (relative doubt about the focal length).
 */
export function wallFromCorners({ corners, width, height, mm = 26, known, slip = 0.003, lens = 0.05 }) {
  const diag = Math.hypot(width, height), f0 = (mm / 43.27) * diag, pts = corners.map(([x, y]) => [(x - width / 2) / f0, (y - height / 2) / f0]), px = (slip * diag) / f0;
  // unknowns: yaw, pitch, roll, the wall's centre x, y, z and its width, all in wall heights, and the log of the focal length's correction
  const project = (q) => {
    const [a, b, c, x, y, z, w, l] = q, k = Math.exp(l), [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const X = u * w / 2, Y = v / 2, x1 = ca * X, z1 = -sa * X, y2 = cb * Y - sb * z1, z2 = sb * Y + cb * z1, x3 = cc * x1 - sc * y2, y3 = sc * x1 + cc * y2, d = Math.max(0.05, z + z2); return [k * (x + x3) / d, k * (y + y3) / d]; });
  };
  const miss = (q) => { const p = project(q), r = []; p.forEach((c, i) => r.push((c[0] - pts[i][0]) / px, (c[1] - pts[i][1]) / px)); r.push(q[7] / lens, q[2] / 0.3); return r; };
  const sum = (r) => r.reduce((s, v) => s + v * v, 0), tall = (Math.abs(pts[3][1] - pts[0][1]) + Math.abs(pts[2][1] - pts[1][1])) / 2, wide = (Math.abs(pts[1][0] - pts[0][0]) + Math.abs(pts[2][0] - pts[3][0])) / 2, mid = [0, 1].map((i) => pts.reduce((s, p) => s + p[i], 0) / 4);
  if (!(tall > 0.01 && wide > 0.01)) return null; let best = null;
  const slope = (q, r) => q.map((v, j) => { const h = 1e-5, p = q.slice(); p[j] += h; return miss(p).map((e, i) => (e - r[i]) / h); });
  for (const yaw of [-0.5, 0, 0.5]) {
    let q = [yaw, 0, 0, mid[0] / tall, mid[1] / tall, 1 / tall, wide / tall / Math.cos(yaw), 0], r = miss(q), c = sum(r), lam = 1e-2;
    for (let it = 0; it < 80; it++) {
      const J = slope(q, r), A = J.map((x) => J.map((y) => x.reduce((s, v, i) => s + v * y[i], 0))), g = J.map((x) => x.reduce((s, v, i) => s + v * r[i], 0)), st = solve(A.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lam) + 1e-9 : v))), g), p = q.map((v, i) => v - st[i]), e = miss(p), d = sum(e);
      if (d < c && p[5] > 0 && p[6] > 0) { const gain = c - d; q = p; r = e; c = d; lam = Math.max(1e-7, lam / 5); if (gain < 1e-10) break; } else { lam *= 8; if (lam > 1e8) break; }
    }
    if (!best || c < best.c) best = { q, r, c };
  }
  const away = (q) => { const [a, b, c, x, y, z] = q, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c), n = [sa * cc + ca * sb * sc, sa * sc - ca * sb * cc, ca * cb]; return Math.abs(n[0] * x + n[1] * y + n[2] * z); };   // along the wall's normal
  const { q, r, c } = best, J = slope(q, r), A = J.map((x) => J.map((y) => x.reduce((s, v, i) => s + v * y[i], 0))), sizes = (p) => known.side === "height" ? [Math.log(p[6]), Math.log(away(p))] : [Math.log(1 / p[6]), Math.log(away(p) / p[6])];
  const base = sizes(q), G = base.map((v, k) => q.map((_, j) => { const p = q.slice(); p[j] += 1e-5; return (sizes(p)[k] - v) / 1e-5; })), sd = G.map((g) => { const s = solve(A.map((row, i) => row.map((v, j) => (i === j ? v + 1e-9 : v))), g); return Math.sqrt(Math.max(0, g.reduce((t, v, i) => t + v * s[i], 0))); });
  const other = known.metres * Math.exp(base[0]), distance = known.metres * Math.exp(base[1]);
  const size = known.side === "height" ? { width: other, height: known.metres } : { width: known.metres, height: other };
  return { ...size, distance, focal: mm * Math.exp(q[7]), error: { width: known.side === "height" ? sd[0] : 0, height: known.side === "height" ? 0 : sd[0], distance: sd[1] }, miss: Math.sqrt(c / 8), turned: q[0] };
}
