// A clock whose digits are plants. A digit that is about to change draws back in the last second or so of its minute, and the
// next one starts to grow as the minute turns. The seconds never grow: the leaves of each number fly to their places in the next
// one, the last digit all the time, the one before it in the last second of every ten. Two pairs of flowers take turns to open.
import { drawFlat, drawFlower, flatMap, clamp, smooth } from './draw.js'; import { Morph } from './morph.js'; import { drawLiving, drawAdrift } from './season.js';
const BACK = 1400, AHEAD = 25000, pad = n => String(n).padStart(2, '0');

export function digits(ms, h12) { const d = new Date(ms), h = d.getHours(), H = h12 ? String(h % 12 || 12) : pad(h); return [...H.padStart(2, ' '), ...pad(d.getMinutes())]; }

// Which numbers the two digits of the seconds are between, and how far on: [from, to, share]. A number stands almost still as it comes due.
export function seconds(ms) { const s = Math.floor(ms / 1000) % 60, u = smooth((ms % 1000 / 1000 - .12) / .88), t = s / 10 | 0; return [[t, (t + 1) % 6, s % 10 === 9 ? u : 0], [s % 10, (s + 1) % 10, u]]; }

export class Clock {
  // make(char, seed) promises a scheduled plant; size: the box of one digit, as width over height
  constructor(make, asp, h12, now = () => Date.now()) { Object.assign(this, { make, asp, h12, now, slots: Array.from({ length: 4 }, () => ({ ch: null, p: null, T: 0, dir: 1, busy: false })), soon: new Map(), tens: null, calm: false, stats: {}, numbers: Array(10).fill(null), ways: new Map(), born: 0, asked: false });
    this.flowers = [.31, .77, .53, .12].map((k, i) => ({ x: 0, y: 0, size: 1, reach: Array(48).fill(1), k, spin: i * .4, t: 0 })); }
  key(i, ch, minute) { return `${i}${ch}${minute}`; }
  get(i, ch, minute) { const k = this.key(i, ch, minute); let q = this.soon.get(k); if (!q) { for (const old of [...this.soon.keys()].slice(0, -8)) this.soon.delete(old); q = this.make(ch, (minute * 4 + i) % 99991); this.soon.set(k, q); } return q; }
  // Moves everything on by dt seconds; true while something on screen still changes.
  tick(dt) { const ms = this.now(), minute = Math.floor(ms / 60000), left = 60000 - ms % 60000, cur = digits(ms, this.h12), next = digits((minute + 1) * 60000, this.h12); let on = false;
    this.slots.forEach((s, i) => { const leaving = next[i] !== cur[i] && left < BACK && !this.calm, want = leaving ? null : cur[i];
      if (next[i] !== cur[i] && left < AHEAD && next[i] !== ' ') this.get(i, next[i], minute + 1).catch(() => {});
      if (s.ch !== want) { on = true; if (s.p && s.T > 0 && !this.calm) { s.T = Math.max(0, Math.min(s.T, s.p.total) - dt * s.p.total / (BACK / 1000 - .25)); } else { s.p = null; s.ch = want; if (want && want !== ' ') { const q = this.get(i, want, minute); q.then(p => { if (s.ch === want && !s.p) { s.p = p; s.T = this.calm ? 1e3 : 0; this.stats[i] = p.stats; this.wake?.(); } }).catch(e => this.fail?.(e)); } } }
      else if (s.p && s.T < s.p.total) { s.T += dt; on = true; } });
    const t = cur[0] === ' ' ? 0 : 1; this.tens ??= t; if (this.tens !== t) { this.tens = this.calm ? t : clamp(this.tens + Math.sign(t - this.tens) * dt / 1.2, 0, 1); on = true; }
    if (!this.asked) { this.asked = true; const [a, b] = seconds(ms), first = [b[0], b[1], (b[1] + 1) % 10, a[0], a[1]]; for (const n of new Set([...first, ...Array(10).keys()])) this.make(String(n), 90001 + n).then(p => { this.numbers[n] = p; this.wake?.(); }).catch(e => this.fail?.(e)); }
    if (this.shows) this.born = this.calm ? 1 : Math.min(1, this.born + dt / 1.1); this.sec = ms / 1000; this.ms = ms; return on; }
  // The seconds appear once every number is worked out, about a second after the clock.
  get shows() { return this.numbers.every(Boolean); }
  way(a, b) { const k = a * 10 + b; if (!this.ways.has(k)) this.ways.set(k, new Morph(this.numbers[a], this.numbers[b])); return this.ways.get(k); }
  get done() { return this.shows && this.born >= 1 && this.slots.every(s => s.ch === ' ' || (s.p && s.T >= s.p.total)); }
  // Where things go: one row on a wide screen, hours over minutes over seconds on a tall one. Returns six boxes [x, y, w, h] and four flowers [x, y, r].
  layout(W, H, top, bottom) { const h = H - top - bottom, tall = W / h < 1, a = this.asp, gap = .13, mid = .30, w = W - 2 * (tall ? .07 : .035) * W, u = smooth(this.tens ?? 1), r = .085;
    if (tall) { const k = Math.min(w / (2 * a + gap), h * .97 / (3 + 2 * mid)), y0 = top + (h - k * (3 + 2 * mid)) / 2, cx = W / 2, x = [cx - (a + gap / 2) * k, cx + gap / 2 * k], row = i => y0 + i * k * (1 + mid), boxes = [0, 1, 2, 3, 4, 5].map(i => [x[i % 2], row(i >> 1), a * k, k]);
      if (u < 1) { boxes[0][0] = x[0]; boxes[1][0] = x[1] * u + (cx - a * k / 2) * (1 - u); } return { k, boxes, dots: [1, 2].flatMap(i => [-.16, .16].map(d => [cx + d * k, row(i) - mid / 2 * k, r * k])) }; }
    const full = 6 * a + 3 * gap + 2 * mid, one = (1 - u) * (a + gap), k = Math.min(w / full, h), y0 = top + (h - k) / 2, x0 = (W - (full - one) * k) / 2 - one * k, at = i => x0 + (i * a + Math.ceil(i / 2) * gap + (i >> 1) * mid) * k;
    return { k, boxes: [0, 1, 2, 3, 4, 5].map(i => [at(i), y0, a * k, k]), dots: [2, 4].flatMap(i => [.32, .70].map(v => [at(i) - mid / 2 * k, y0 + v * k, r * k])) }; }
  each(L, draw) { this.slots.forEach((s, i) => { if (!s.p || s.T <= 0) return; const [x, y, , h] = L.boxes[i], k = h / s.p.h; draw(flatMap(k, x, y), s.p, s.T, k); }); }
  drawDigits(pen, L, pal, look, bare) { this.each(L, (M, p, T) => drawFlat(pen, M, p, T, pal, look, bare)); }
  // The flowers of the hours and minutes while they bloom and fade, then their petals in the air, above every digit.
  drawLife(pen, L, pal, breeze) { this.each(L, (M, p, T) => { for (const f of p.flowers) if (!f.tag) drawLiving(pen, M, f, T, p.r, pal); }); this.each(L, (M, p, T, k) => drawAdrift(pen, M, p, T, pal, breeze(k))); }
  drawSeconds(pen, L, pal, look) { if (!this.shows || !this.born) return; seconds(this.ms).forEach(([a, b, u], i) => { const [x, y, , h] = L.boxes[4 + i]; this.way(a, b).draw(pen, flatMap(h, x, y), this.calm ? 0 : u, pal, look, smooth(this.born)); }); }
  drawDots(pen, L, pal) { const f = this.sec % 2; this.flowers.forEach((o, i) => { const [x, y, r] = L.dots[i], u = (f + i) % 2, open = this.calm ? 1 : u < 1 ? smooth(u / .55) : 1 - smooth((u - 1) / .55); drawFlower(pen, flatMap(r, x, y), o, .62 + 1.5 * open, .55, pal); }); }
  get turning() { return !this.calm; }
}
