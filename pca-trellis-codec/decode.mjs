// Reads an index written by export.py and searches it. No dependencies; runs in a browser or in Node.
export function open(buf) {
  const u8 = new Uint8Array(buf), nl = u8.indexOf(10), h = JSON.parse(new TextDecoder().decode(u8.subarray(0, nl)));
  const { n, d, axes, codeBytes: B, L } = h, S = 1 << L; let p = nl + 1;
  const f32 = k => { const a = new Float32Array(buf, p, k); p += 4 * k; return a; };
  const mu = f32(d), scale = f32(axes), amp = f32(axes), mult = f32(axes);
  const K = u8.subarray(p, p += axes), V = new Int8Array(buf, p, axes * d); p += axes * d;
  return { ...h, S, mu, scale, amp, mult, K, V, packed: u8.subarray(p, p + n * (B + 2)), g: gauss(S) };
}
// Unit-variance Gaussian quantiles at (i + 1/2) / S (Acklam's approximation and one Halley step).
function gauss(S) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
    b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
    c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
    e = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const poly = (k, x) => k.reduce((s, v) => s * x + v, 0);
  const erfc = x => { const z = Math.abs(x), t = 1 / (1 + 0.5 * z), r = t * Math.exp(-z * z + poly([0.17087277, -0.82215223, 1.48851587, -1.13520398, 0.27886807, -0.18628806, 0.09678418, 0.37409196, 1.00002368, -1.26551223], t)); return x >= 0 ? r : 2 - r; };
  const o = new Float64Array(S);
  for (let i = 0; i < S; i++) {
    const q = (i + 0.5) / S; let x;
    if (q < 0.02425) { const r = Math.sqrt(-2 * Math.log(q)); x = poly(c, r) / poly([...e, 1], r); }
    else if (q > 0.97575) { const r = Math.sqrt(-2 * Math.log(1 - q)); x = -poly(c, r) / poly([...e, 1], r); }
    else { const s = q - 0.5, r = s * s; x = poly(a, r) * s / poly([...b, 1], r); }
    o[i] = x;
  }
  let s = 0; for (const x of o) s += x * x; s = Math.sqrt(s / S);
  return o.map(x => x / s);
}
function project(ix, q) {
  const { d, axes, V, scale, mu } = ix, o = new Float32Array(axes);
  for (let i = 0; i < axes; i++) { let s = 0; for (let j = 0, r = i * d; j < d; j++) s += (q[j] - mu[j]) * V[r + j]; o[i] = s * scale[i]; }
  return o;
}
// Search straight from the packed bytes. Memory: the download itself and one table of axes * S floats.
export function scores(ix, q) {
  const { n, axes, codeBytes: B, L, S, K, amp, mult, g, packed, f, m } = ix, y = project(ix, q), T = new Float32Array(axes * S), mask = S - 1;
  for (let i = 0; i < axes; i++) { const w = y[i] * amp[i], a = mult[i]; for (let s = 0; s < S; s++) T[i * S + s] = w * g[(a * s) & mask]; }
  let qm = 0; for (let j = 0; j < q.length; j++) qm += q[j] * ix.mu[j];
  const out = new Float32Array(n);
  for (let v = 0, p = 0; v < n; v++, p += 2) {
    let buf = 0, have = 0, s = 0, sum = 0;
    for (let i = 0, r = 0; i < axes; i++, r += S) {
      const k = K[i];
      if (k) { while (have < k) { buf = (buf << 8 | packed[p++]) & 0xffffff; have += 8; } have -= k; s = (s << k | (buf >> have) & ((1 << k) - 1)) & mask; }
      sum += T[r + s];
    }
    out[v] = sum * (f[0] + f[1] * packed[p]) + m[0] + m[1] * packed[p + 1] + qm;
  }
  return out;
}
// Or unpack once to one signed byte per axis, which makes every later search a plain dot product.
export function unpack(ix) {
  const { n, axes, L, S, K, mult, g, packed } = ix, mask = S - 1, big = g[S - 1], T = new Int8Array(axes * S), Z = new Int8Array(n * axes), side = new Uint8Array(2 * n);
  for (let i = 0; i < axes; i++) for (let s = 0; s < S; s++) T[i * S + s] = Math.round(g[(mult[i] * s) & mask] / big * 127);
  for (let v = 0, p = 0, z = 0; v < n; v++, p += 2) {
    let buf = 0, have = 0, s = 0;
    for (let i = 0, r = 0; i < axes; i++, r += S) {
      const k = K[i];
      if (k) { while (have < k) { buf = (buf << 8 | packed[p++]) & 0xffffff; have += 8; } have -= k; s = (s << k | (buf >> have) & ((1 << k) - 1)) & mask; }
      Z[z++] = T[r + s];
    }
    side[2 * v] = packed[p]; side[2 * v + 1] = packed[p + 1];
  }
  return { Z, side, unit: big / 127 };
}
export function scoresUnpacked(ix, u, q) {
  const { n, axes, amp, f, m } = ix, y = project(ix, q), w = new Float32Array(axes); let qm = 0;
  for (let i = 0; i < axes; i++) w[i] = y[i] * amp[i] * u.unit;
  for (let j = 0; j < q.length; j++) qm += q[j] * ix.mu[j];
  const out = new Float32Array(n), Z = u.Z;
  for (let v = 0, z = 0; v < n; v++) { let s = 0; for (let i = 0; i < axes; i++) s += w[i] * Z[z++]; out[v] = s * (f[0] + f[1] * u.side[2 * v]) + m[0] + m[1] * u.side[2 * v + 1] + qm; }
  return out;
}
export const top = (s, k) => { const o = []; for (let i = 0; i < s.length; i++) if (o.length < k || s[i] > s[o[k - 1]]) { let j = o.length < k ? o.length : k - 1; while (j && s[o[j - 1]] < s[i]) { o[j] = o[j - 1]; j--; } o[j] = i; } return o; };
