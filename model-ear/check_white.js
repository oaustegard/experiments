// Is the ear that carries the plucks still white noise WHILE it plucks? 400 noise seeds, one note each.
// Reports the normalised autocorrelation at the note's period over the first 150 ms, for the plucked ear
// and, as a positive control, for the sum of the two ears (where the hidden string becomes audible).
const S = require('./synth.js'), SR = 44100, N = 400, m = Math.round(.15 * SR), a0 = Math.round(.7 * SR), lag = Math.round(SR / 220);
let r = [], c = [], v = []; const ac = x => { let p = 0, q = 0; for (let i = a0; i < a0 + m; i++) { p += x[i] * x[i + lag]; q += x[i] * x[i]; } return [p / q, q / m]; };
for (let s = 1; s <= N; s++) {
  const o = S.pluckBetween({ deg: [0], seed: s, raw: true }), sum = o.L.map((x, i) => x + o.R[i]), [p, q] = ac(o.R); r.push(p); v.push(q); c.push(ac(sum)[0]);
}
const mean = x => x.reduce((p, q) => p + q) / x.length, se = x => Math.sqrt(mean(x.map(y => (y - mean(x)) ** 2)) / x.length);
console.log(JSON.stringify({ seeds: N, lag, plucked_ear: [mean(r), se(r)], variance: [mean(v), se(v)], both_ears_summed: [mean(c), se(c)] }));
