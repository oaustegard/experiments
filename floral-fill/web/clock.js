// A clock whose digits are plants. A digit that is about to change draws back in the last second or so of its minute, and the
// next one starts to grow as the minute turns. Between the hours and the minutes, two flowers take turns to open.
import { drawFlat, drawFlower, flatMap, clamp, smooth } from './draw.js';
const BACK = 1400, AHEAD = 25000, pad = n => String(n).padStart(2, '0');

export function digits(ms, h12) { const d = new Date(ms), h = d.getHours(), H = h12 ? String(h % 12 || 12) : pad(h); return [...H.padStart(2, ' '), ...pad(d.getMinutes())]; }

export class Clock {
  // make(char, seed) promises a scheduled plant; size: the box of one digit, as width over height
  constructor(make, asp, h12, now = () => Date.now()) { Object.assign(this, { make, asp, h12, now, slots: Array.from({ length: 4 }, () => ({ ch: null, p: null, T: 0, dir: 1, busy: false })), soon: new Map(), tens: null, calm: false, stats: {} });
    this.flowers = [.31, .77].map((k, i) => ({ x: 0, y: 0, size: 1, reach: Array(48).fill(1), k, spin: i * .4, t: 0 })); }
  key(i, ch, minute) { return `${i}${ch}${minute}`; }
  get(i, ch, minute) { const k = this.key(i, ch, minute); let q = this.soon.get(k); if (!q) { for (const old of [...this.soon.keys()].slice(0, -8)) this.soon.delete(old); q = this.make(ch, (minute * 4 + i) % 99991); this.soon.set(k, q); } return q; }
  // Moves everything on by dt seconds; true while something on screen still changes.
  tick(dt) { const ms = this.now(), minute = Math.floor(ms / 60000), left = 60000 - ms % 60000, cur = digits(ms, this.h12), next = digits((minute + 1) * 60000, this.h12); let on = false;
    this.slots.forEach((s, i) => { const leaving = next[i] !== cur[i] && left < BACK && !this.calm, want = leaving ? null : cur[i];
      if (next[i] !== cur[i] && left < AHEAD && next[i] !== ' ') this.get(i, next[i], minute + 1).catch(() => {});
      if (s.ch !== want) { on = true; if (s.p && s.T > 0 && !this.calm) { s.T = Math.max(0, Math.min(s.T, s.p.total) - dt * s.p.total / (BACK / 1000 - .25)); } else { s.p = null; s.ch = want; if (want && want !== ' ') { const q = this.get(i, want, minute); q.then(p => { if (s.ch === want && !s.p) { s.p = p; s.T = this.calm ? 1e3 : 0; this.stats[i] = p.stats; this.wake?.(); } }).catch(e => this.fail?.(e)); } } }
      else if (s.p && s.T < s.p.total) { s.T += dt; on = true; } });
    const t = cur[0] === ' ' ? 0 : 1; this.tens ??= t; if (this.tens !== t) { this.tens = this.calm ? t : clamp(this.tens + Math.sign(t - this.tens) * dt / 1.2, 0, 1); on = true; }
    this.sec = ms / 1000; return on; }
  get done() { return this.slots.every(s => s.ch === ' ' || (s.p && s.T >= s.p.total)); }
  // Where things go: one row on a wide screen, hours over minutes on a tall one. Returns four boxes [x, y, w, h] and two flowers [x, y, r].
  layout(W, H, top, bottom) { const tall = W / (H - top - bottom) < 1, a = this.asp, gap = .13, m = tall ? .07 * W : .045 * W, w = W - 2 * m, h = H - top - bottom, u = smooth(this.tens ?? 1);
    if (tall) { const mid = .30, k = Math.min(w / (2 * a + gap), h / (2 + mid)), y0 = top + (h - k * (2 + mid)) / 2, cx = W / 2, two = (a + gap / 2) * k, x1 = cx - two * u - a * k / 2 * (1 - u);
      const second = cx + gap / 2 * k * u - a * k / 2 * (1 - u); return { k, boxes: [[cx - two, y0, a * k, k], [second, y0, a * k, k], [cx - two, y0 + k * (1 + mid), a * k, k], [cx + gap / 2 * k, y0 + k * (1 + mid), a * k, k]], dots: [[cx - .16 * k, y0 + k * (1 + mid / 2), .085 * k], [cx + .16 * k, y0 + k * (1 + mid / 2), .085 * k]] }; }
    const mid = .30, full = (4 * a + 2 * gap + mid), n = full - (1 - u) * (a + gap), k = Math.min(w / full, h), y0 = top + (h - k) / 2, x0 = (W - n * k) / 2 - (1 - u) * (a + gap) * k, at = i => x0 + (i * a + (i > 0 ? gap : 0) + (i > 1 ? mid - gap : 0) + (i > 2 ? gap : 0) + (i > 1 ? gap : 0)) * k;
    const cx = at(1) + a * k + (at(2) - at(1) - a * k) / 2; return { k, boxes: [0, 1, 2, 3].map(i => [at(i), y0, a * k, k]), dots: [[cx, y0 + .32 * k, .085 * k], [cx, y0 + .70 * k, .085 * k]] }; }
  drawDigits(pen, L, pal, look) { this.slots.forEach((s, i) => { if (!s.p || s.T <= 0) return; const [x, y, w, h] = L.boxes[i], k = h / s.p.h; drawFlat(pen, flatMap(k, x, y), s.p, s.T, pal, look); }); }
  drawDots(pen, L, pal) { const f = this.sec % 2; this.flowers.forEach((o, i) => { const [x, y, r] = L.dots[i], u = (f + i) % 2, open = this.calm ? 1 : u < 1 ? smooth(u / .55) : 1 - smooth((u - 1) / .55); drawFlower(pen, flatMap(r, x, y), o, .62 + 1.5 * open, .55, pal); }); }
  // The flowers move only in the first part of each second.
  get turning() { return !this.calm && this.sec % 1 < .62; }
}
