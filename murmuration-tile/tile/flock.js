// Boids on a spatial grid. No network, no storage: everything lives in memory.
const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const hint = document.getElementById('hint');

let W = 0, H = 0, dpr = 1;
let birds = [];
let target = null;          // {x, y} while the pointer is held
let startles = 0;
let send = null;            // set when the host speaks tp-data

const P = {
  count: 500, maxSpeed: 2.8, minSpeed: 1.4, view: 40, sep: 14,
  align: 0.1, cohere: 0.0035, separate: 0.1, edge: 0.07, lead: 0.0009, wander: 0.014,
};

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function spawn(n) {
  const cx = W * (0.3 + Math.random() * 0.4), cy = H * (0.3 + Math.random() * 0.3);
  birds = Array.from({ length: n }, () => {
    const a = Math.random() * Math.PI * 2;
    return { x: cx + (Math.random() - .5) * W * .3, y: cy + (Math.random() - .5) * H * .3,
             vx: Math.cos(a) * 2, vy: Math.sin(a) * 2, panic: 0 };
  });
}

function startle(x, y, strength = 1) {
  startles++;
  for (const b of birds) {
    const dx = b.x - x, dy = b.y - y, d = Math.hypot(dx, dy) || 1;
    const k = strength * Math.max(0, 1 - d / 260);
    b.vx += (dx / d) * 7 * k; b.vy += (dy / d) * 7 * k; b.panic = Math.max(b.panic, k);
  }
  send?.({ event: 'startle', x: x / W, y: y / H, startles });
}

let tick = 0;
function step() {
  tick++;
  // a slow Lissajous roost point the whole flock leans toward, so it sweeps as one body
  const wx = W * (0.5 + 0.33 * Math.sin(tick * 0.0041)), wy = H * (0.38 + 0.2 * Math.sin(tick * 0.0067 + 1));
  const cell = P.view, cols = Math.ceil(W / cell) + 1, grid = new Map();
  for (const b of birds) {
    const k = Math.floor(b.x / cell) + Math.floor(b.y / cell) * cols;
    (grid.get(k) || grid.set(k, []).get(k)).push(b);
  }
  const margin = Math.min(W, H) * 0.12;
  for (const b of birds) {
    let n = 0, ax = 0, ay = 0, cx = 0, cy = 0, sx = 0, sy = 0;
    const gx = Math.floor(b.x / cell), gy = Math.floor(b.y / cell);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const list = grid.get(gx + i + (gy + j) * cols);
      if (!list) continue;
      for (const o of list) {
        if (o === b) continue;
        const dx = o.x - b.x, dy = o.y - b.y, d2 = dx * dx + dy * dy;
        if (d2 > P.view * P.view) continue;
        n++; ax += o.vx; ay += o.vy; cx += o.x; cy += o.y;
        if (d2 < P.sep * P.sep) { const d = Math.sqrt(d2) || .01; sx -= dx / d; sy -= dy / d; }
      }
    }
    if (n) {
      const calm = 1 - b.panic;
      b.vx += ((ax / n - b.vx) * P.align + (cx / n - b.x) * P.cohere) * calm + sx * P.separate;
      b.vy += ((ay / n - b.vy) * P.align + (cy / n - b.y) * P.cohere) * calm + sy * P.separate;
    }
    { const dx = wx - b.x, dy = wy - b.y, d = Math.hypot(dx, dy) || 1;
      b.vx += dx / d * P.wander; b.vy += dy / d * P.wander; }
    if (target) { b.vx += (target.x - b.x) * P.lead; b.vy += (target.y - b.y) * P.lead; }
    if (b.x < margin) b.vx += P.edge; else if (b.x > W - margin) b.vx -= P.edge;
    if (b.y < margin) b.vy += P.edge; else if (b.y > H - margin * 1.6) b.vy -= P.edge * 1.4;
    const s = Math.hypot(b.vx, b.vy) || 1;
    const max = P.maxSpeed * (1 + b.panic * 1.5);
    if (s > max) { b.vx *= max / s; b.vy *= max / s; }
    else if (s < P.minSpeed) { b.vx *= P.minSpeed / s; b.vy *= P.minSpeed / s; }
    b.x += b.vx; b.y += b.vy; b.panic *= 0.97;
  }
}

function sky() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1b1f3a'); g.addColorStop(0.55, '#5a3d5c');
  g.addColorStop(0.85, '#c8664a'); g.addColorStop(1, '#f0a868');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // distant treeline
  ctx.fillStyle = '#120f1c';
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) ctx.lineTo(x, H - 14 - 10 * Math.sin(x * 0.013) - 6 * Math.sin(x * 0.051 + 1));
  ctx.lineTo(W, H); ctx.fill();
}

function draw(t) {
  sky();
  ctx.fillStyle = 'rgba(14,10,20,.85)';
  for (const b of birds) {
    const a = Math.atan2(b.vy, b.vx), flap = Math.sin(t * 0.02 + b.x * 0.1) * 1.2;
    const c = Math.cos(a), s = Math.sin(a);
    ctx.beginPath();
    ctx.moveTo(b.x + c * 3, b.y + s * 3);
    ctx.lineTo(b.x - c * 2 - s * (3 + flap), b.y - s * 2 + c * (3 + flap));
    ctx.lineTo(b.x - c * 1, b.y - s * 1);
    ctx.lineTo(b.x - c * 2 + s * (3 + flap), b.y - s * 2 - c * (3 + flap));
    ctx.closePath(); ctx.fill();
  }
}

function frame(t) { step(); draw(t); requestAnimationFrame(frame); }

function point(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = point(e); target = downAt; canvas.setPointerCapture(e.pointerId); hint.style.opacity = 0; });
canvas.addEventListener('pointermove', (e) => { if (target) target = point(e); });
canvas.addEventListener('pointerup', (e) => {
  const p = point(e);
  if (downAt && Math.hypot(p.x - downAt.x, p.y - downAt.y) < 6) startle(p.x, p.y);
  target = null; downAt = null;
});

window.addEventListener('resize', resize);
resize(); spawn(P.count); requestAnimationFrame(frame);
setTimeout(() => { hint.style.opacity = 0; }, 6000);

// tp-data vocabulary:
//   in:  { startle: true | {x, y} }   x, y in 0..1
//        { count: 50..1500 }          respawn with that many birds
//   out: { ready, accepts }, { event: 'startle', x, y, startles }, { ok, error? } replies
try {
  const data = await import('/.well-known/web-tiles/data.js');
  send = data.sendData;
  data.addDataHandler((m) => {
    if (m && m.startle) {
      const x = typeof m.startle.x === 'number' ? m.startle.x : Math.random();
      const y = typeof m.startle.y === 'number' ? m.startle.y : Math.random() * .6;
      startle(x * W, y * H, 1.2);
      send({ ok: true });
    } else if (m && Number.isFinite(m.count)) {
      const n = Math.round(Math.min(1500, Math.max(50, m.count)));
      spawn(n); send({ ok: true, count: n });
    } else {
      send({ ok: false, error: 'expected { startle } or { count }' });
    }
  });
  data.listen();
  send({ ready: true, accepts: ['startle', 'count'] });
} catch {
  // No host data channel; the flock runs on its own.
}
