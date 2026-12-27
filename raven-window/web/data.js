// Unpacks window.json into the arrays that glass.js draws, and picks the colour of every pane.
const raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
export function rng(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function unpack(j) { const D = { ...j }, un = u => Float32Array.from(u, v => v / 32 - 20); D.pos = un(new Uint16Array(raw(j.pos))); D.pane = new Uint16Array(raw(j.pane)); D.tri = new (j.pos.length / 4 * 3 / 4 < 65536 ? Uint16Array : Uint32Array)(raw(j.tri)); const lead = un(new Uint16Array(raw(j.lead))), ends = new Int16Array(raw(j.ends));
  const p = [], n = [], w = [], ix = [], meet = new Map(); D.touch = []; let at = 0;
  for (let e = 0; e < ends.length; e += 4) { const m = ends[e], hw = ends[e + 1] / 20, a = ends[e + 2], b = ends[e + 3], P = []; for (let i = 0; i < m; i++) P.push([lead[2 * (at + i)], lead[2 * (at + i) + 1]]); at += m; if (a >= 0 && b >= 0) D.touch.push([a, b, m]);
    const ring = m > 3 && Math.hypot(P[0][0] - P[m - 1][0], P[0][1] - P[m - 1][1]) < .1, dir = i => { const u = P[Math.max(0, i)], v = P[Math.min(m - 1, i + 1)], l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [(v[0] - u[0]) / l, (v[1] - u[1]) / l]; }, base = p.length / 2;
    for (let i = 0; i < m; i++) { let u = i ? dir(i - 1) : ring ? dir(m - 2) : dir(0), v = i < m - 1 ? dir(i) : ring ? dir(0) : dir(m - 2), x = -(u[1] + v[1]), y = u[0] + v[0]; const l = Math.hypot(x, y) || 1; x /= l; y /= l; const k = 1 / Math.max(.5, x * -v[1] + y * v[0]); for (const s of [-1, 1]) { p.push(...P[i]); n.push(x * k, y * k, s); w.push(hw); } if (i) { const q = base + 2 * i; ix.push(q - 2, q - 1, q, q - 1, q + 1, q); } }
    if (!ring) for (const q of [P[0], P[m - 1]]) { const k = q.map(v => v.toFixed(1)).join(), o = meet.get(k) || [...q, 0, 0]; o[2] = Math.max(o[2], hw); o[3]++; meet.set(k, o); } }
  D.strip = { p: new Float32Array(p), n: new Float32Array(n), w: new Float32Array(w), i: new Uint32Array(ix) }; D.joints = [...meet.values()].map(([x, y, r, c]) => [x, y, r * 1.02 + (c > 2 ? .75 : 0)]);
  D.panes.forEach((q, i) => { q.i = i; if (q.m) { let s = 0; q.sum = q.m.map(v => s += v); } }); D.jewel = new Set(D.jewels.map(q => q[3])); return D; }

// How many of a pane's memories existed after v months (v may lie between two months).
export const made = (q, v) => { const k = Math.min(q.m.length, Math.floor(v)), u = v - k; return (k ? q.sum[k - 1] : 0) + (k < q.m.length ? q.m[k] * u : 0); };

// Transmitted light, linear. Each raven colour turns toward a second one as the light moves, as feathers do.
const RAVEN = [ [[.003, .024, .34], [.050, .006, .33]], [[.014, .010, .24], [.003, .055, .30]], [[.070, .004, .26], [.010, .020, .34]], [[.115, .003, .145], [.040, .007, .30]], [[.002, .095, .135], [.003, .028, .32]], [[.002, .120, .040], [.002, .085, .160]], [[.003, .050, .200], [.002, .130, .160]] ];
const far = RAVEN.map(([a]) => RAVEN.map(([b]) => Math.hypot(...a.map((v, k) => (Math.sqrt(v) - Math.sqrt(b[k])) * [1.2, 1.3, .8][k]))));
export function palette(D) { const n = D.topics.length, W = Array.from({ length: n }, () => new Float64Array(n)), R = rng(5); for (const [a, b, m] of D.touch) { const s = D.panes[a].t, t = D.panes[b].t; if (s !== t) { W[s][t] += m; W[t][s] += m; } }
  const cost = c => { let q = 0; const used = new Array(RAVEN.length).fill(0); c.forEach(k => used[k]++); for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (W[a][b]) q += (3 + Math.log(W[a][b])) * Math.exp(-far[c[a]][c[b]] * 7); for (const u of used) q += .5 * (u - n / RAVEN.length) ** 2; return q; };
  let best = null, bc = 1e9; for (let s = 0; s < 6; s++) { let c = Array.from({ length: n }, () => R() * RAVEN.length | 0), q = cost(c); for (let i = 0; i < 2500; i++) { const T = .6 * (1 - i / 2500) + .01, k = R() * n | 0, old = c[k]; c[k] = R() * RAVEN.length | 0; const z = cost(c); if (z < q || R() < Math.exp((q - z) / T)) q = z; else c[k] = old; } if (q < bc) { bc = q; best = c.slice(); } } return best; }

export function paint(D, glass) { const R = rng(11), of = palette(D), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t); D.topics.forEach((t, i) => { t.colour = RAVEN[of[i]]; });
  D.panes.forEach((q, i) => { const r = R(), s = R(), tilt = [(R() - .5) * .62, (R() - .5) * .62]; let a, b = [0, 0, 0], turn = 0;
    if (q.k === 0) { const [c, d] = RAVEN[of[q.t]], age = q.m.reduce((z, v, k) => z + v * k, 0) / q.n / (q.m.length - 1), k = .55 + .8 * r + .6 * age; a = mix(c, [.30, .38, .60], .01 + .08 * age * s).map(v => v * k); b = d.map(v => v * k); turn = .85; }
    else if (q.k === 1) a = q.halo ? mix([.95, .40, .018], [1, .60, .10], r * r).map(v => v * (.85 + .35 * s)) : mix(mix([.60, .74, .70], [.78, .76, .60], r), [.76, .66, .68], s * .45).map(v => v * (.72 + .34 * R()));
    else if (q.k === 2) a = mix([.34, .004, .008], [.52, .016, .006], r * r).map(v => v * (.75 + .5 * s)); else if (q.k === 3) { a = [.0075, .0085, .020]; tilt[0] = .05; tilt[1] = .1; b = [.016, .009, .038]; turn = .8; } else { a = [1, .46, .02]; tilt[0] = tilt[1] = 0; }
    glass.colour(i, a, b, turn, tilt); }); }
export const swatch = ([a, b]) => { const c = v => `rgb(${v.map(x => Math.round(255 * Math.pow(1 - Math.exp(-x * 3.4), .4545))).join(' ')})`; return `linear-gradient(135deg, ${c(a)}, ${c(b)})`; };
