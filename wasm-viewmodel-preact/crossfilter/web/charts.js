// The two canvas charts. Both are pure drawing: they take the last snapshot, the meta the ViewModel sent once and
// the pulses of recent edits, and put pixels on a canvas. They hold no counts of their own.
import { rings } from "./world.js";

export const STAGE_COLORS = ["#38bdf8", "#818cf8", "#e879f9", "#fb923c", "#4ade80", "#f87171"];
export const OWNER_COLORS = ["#8b93a7", "#f472b6", "#a78bfa", "#60a5fa", "#2dd4bf", "#a3e635", "#fbbf24", "#fb923c", "#f87171"];
export const PULSE_MS = 1100;

const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const kfmt = (v) => (v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1000 ? Math.round(v / 1000) + "k" : String(Math.round(v)));
const money = (v) => "$" + kfmt(v);

// ---------------------------------------------------------------- histogram

export const HIST = { padX: 14, top: 26, bottom: 20 };

export function histGeom(W, H) {
  return { x0: HIST.padX, x1: W - HIST.padX, top: HIST.top, bottom: H - HIST.bottom };
}

export const valueToX = (v, W, vmax) => { const g = histGeom(W, 1); return g.x0 + (v / vmax) * (g.x1 - g.x0); };
export const xToValue = (x, W, vmax) => { const g = histGeom(W, 1); return Math.max(0, Math.min(vmax, ((x - g.x0) / (g.x1 - g.x0)) * vmax)); };

export function drawHistogram(ctx, W, H, s, meta, pulses, now, state) {
  const { x0, x1, top, bottom } = histGeom(W, H);
  const bins = meta.bins, vmax = meta.vmax;
  const bw = (x1 - x0) / bins, ph = bottom - top;
  ctx.clearRect(0, 0, W, H);

  // The scale is fixed by the unfiltered counts, so a filter shrinks bars instead of rescaling them.
  let ymax = 1;
  for (let b = 0; b < bins; b++) if (s.hist_base[b] > ymax) ymax = s.hist_base[b];
  ymax *= 1.06;
  const hy = (n) => (n / ymax) * ph;

  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.beginPath();
  for (let k = 0; k <= 4; k++) { const y = Math.round(bottom - (ph * k) / 4) + 0.5; ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  ctx.stroke();

  // The unfiltered shape, behind everything.
  ctx.fillStyle = "rgba(255,255,255,0.055)";
  ctx.strokeStyle = "rgba(255,255,255,0.20)";
  for (let b = 0; b < bins; b++) {
    const h = hy(s.hist_base[b]), x = x0 + b * bw + 0.5;
    ctx.fillRect(x, bottom - h, bw - 1, h);
  }
  ctx.beginPath();
  for (let b = 0; b < bins; b++) { const y = bottom - hy(s.hist_base[b]) + 0.5; ctx.moveTo(x0 + b * bw + 0.5, y); ctx.lineTo(x0 + (b + 1) * bw - 0.5, y); }
  ctx.stroke();

  const stack = (alpha) => {
    for (let b = 0; b < bins; b++) {
      let y = bottom;
      const x = x0 + b * bw + 1;
      for (let st = 0; st < 6; st++) {
        const n = s.hist[b * 6 + st];
        if (!n) continue;
        const h = hy(n);
        ctx.fillStyle = rgba(STAGE_COLORS[st], alpha);
        ctx.fillRect(x, y - h, bw - 2, h);
        y -= h;
      }
    }
  };
  const br = s.brush;
  const xlo = br ? valueToX(br[0], W, vmax) : x0, xhi = br ? valueToX(br[1], W, vmax) : x1;
  if (br) {
    stack(0.34);
    ctx.save();
    ctx.beginPath();
    ctx.rect(xlo, 0, xhi - xlo, H);
    ctx.clip();
    stack(1);
    // a soft light on the window itself
    const g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, "rgba(255,255,255,0.10)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(xlo, top, xhi - xlo, ph);
    ctx.restore();
  } else {
    stack(0.92);
  }

  // Edits by other users: a flash on the bar the account left and the bar it arrived in.
  for (const p of pulses) {
    if (!(p.vis & 1)) continue;
    const k = 1 - (now - p.t0) / PULSE_MS;
    if (k <= 0) continue;
    const flash = (b, col) => {
      let n = 0;
      for (let st = 0; st < 6; st++) n += s.hist[b * 6 + st];
      const cx = x0 + (b + 0.5) * bw, cy = bottom - hy(n), r = 10 + 16 * (1 - k);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, rgba(col, 0.9 * k));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    };
    if (p.bin0 !== p.bin1) flash(p.bin0, "#fb7185");
    flash(p.bin1, "#bbf7d0");
  }

  // x axis
  ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillStyle = "rgba(200,210,235,0.55)";
  ctx.textBaseline = "alphabetic";
  const ticks = W < 420 ? [0, 250000, 500000] : [0, 100000, 200000, 300000, 400000, 500000];
  for (const t of ticks) {
    const x = valueToX(t, W, vmax);
    ctx.textAlign = t === 0 ? "left" : t === vmax ? "right" : "center";
    ctx.fillText(money(t), t === 0 ? x - 2 : t === vmax ? x + 2 : x, H - 5);
  }

  // the brush: edges, grips and the two values
  if (br) {
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fillRect(xlo - 1, top - 4, 2, ph + 4);
    ctx.fillRect(xhi - 1, top - 4, 2, ph + 4);
    for (const [x, hot] of [[xlo, state.hot === "lo"], [xhi, state.hot === "hi"]]) {
      const gh = 34, gw = 12, gy = top + ph / 2 - gh / 2;
      ctx.fillStyle = hot ? "#ffffff" : "rgba(244,247,255,0.96)";
      roundRect(ctx, x - gw / 2, gy, gw, gh, 6);
      ctx.fill();
      ctx.strokeStyle = "rgba(20,28,60,0.55)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x - 2, gy + 10); ctx.lineTo(x - 2, gy + gh - 10);
      ctx.moveTo(x + 2, gy + 10); ctx.lineTo(x + 2, gy + gh - 10);
      ctx.stroke();
    }
    ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
    const close = xhi - xlo < 96;
    tag(ctx, money(br[0]), close ? xlo - 4 : xlo, close ? "right" : "center", 3, W);
    tag(ctx, money(br[1]), close ? xhi + 4 : xhi, close ? "left" : "center", 3, W);
  } else {
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillStyle = "rgba(210,220,245,0.5)";
    ctx.textAlign = "center";
    ctx.fillText("Drag across the bars to brush a value range", (x0 + x1) / 2, top - 8);
  }
}

function tag(ctx, text, x, align, y, W) {
  const w = ctx.measureText(text).width + 12;
  let left = align === "center" ? x - w / 2 : align === "left" ? x : x - w;
  left = Math.max(1, Math.min(W - w - 1, left));
  ctx.fillStyle = "rgba(244,247,255,0.96)";
  roundRect(ctx, left, y, w, 18, 9);
  ctx.fill();
  ctx.fillStyle = "#101733";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + 6, y + 9.5);
  ctx.textBaseline = "alphabetic";
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- maps

const RAMP = [[167, 139, 250], [56, 189, 248], [134, 239, 172]];
const mix = (a, b, t) => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];

export const VIEWS = {
  world: { lon0: -128, lon1: 180, lat0: -52, lat1: 76 },
  europe: { lon0: -12, lon1: 30, lat0: 35.5, lat1: 71.5 },
};

const project = (view, W, H, lon, lat) => [
  ((lon - view.lon0) / (view.lon1 - view.lon0)) * W,
  ((view.lat1 - lat) / (view.lat1 - view.lat0)) * H,
];

let RINGS = null;

// The land, once per size: a stippled fill, a coastline and a graticule on their own canvas, so a frame is one drawImage.
export function makeLand(W, H, dpr, view) {
  RINGS = RINGS || rings();
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(W * dpr));
  c.height = Math.max(1, Math.round(H * dpr));
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  const span = view.lon1 - view.lon0;
  const step = span > 100 ? 30 : 10;
  ctx.strokeStyle = "rgba(160,190,255,0.07)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let lon = Math.ceil(view.lon0 / step) * step; lon <= view.lon1; lon += step) {
    const [x] = project(view, W, H, lon, 0);
    ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, H);
  }
  for (let lat = Math.ceil(view.lat0 / step) * step; lat <= view.lat1; lat += step) {
    const [, y] = project(view, W, H, 0, lat);
    ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(W, Math.round(y) + 0.5);
  }
  ctx.stroke();
  const path = new Path2D();
  for (const r of RINGS) {
    r.forEach(([lon, lat], i) => {
      const [x, y] = project(view, W, H, lon, lat);
      if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
    });
    path.closePath();
  }
  ctx.fillStyle = "rgba(120,160,255,0.075)";
  ctx.fill(path);
  ctx.save();
  ctx.clip(path);
  ctx.fillStyle = "rgba(150,190,255,0.30)";
  const pitch = span > 100 ? 5 : 6;
  for (let y = 1; y < H; y += pitch) for (let x = ((y / pitch) & 1) * (pitch / 2) + 1; x < W; x += pitch) ctx.fillRect(x, y, 1.2, 1.2);
  ctx.restore();
  ctx.strokeStyle = "rgba(170,205,255,0.42)";
  ctx.lineWidth = 0.9;
  ctx.lineJoin = "round";
  ctx.stroke(path);
  return c;
}

export function cityDots(view, W, H, s, meta) {
  let maxBase = 1;
  for (let i = 0; i < meta.cities.length; i++) if (s.city_base[i] > maxBase) maxBase = s.city_base[i];
  const rmax = Math.max(5, Math.min(W, H) * (view.lon1 - view.lon0 > 100 ? 0.034 : 0.062));
  return meta.cities.map((c, i) => {
    const [x, y] = project(view, W, H, c.lon, c.lat);
    const n = s.city[i];
    return { i, x, y, n, r: n > 0 ? 1.8 + (rmax - 1.8) * Math.sqrt(n / maxBase) : 0, rmax, inView: x >= -4 && x <= W + 4 && y >= -4 && y <= H + 4 };
  });
}

export function drawMap(ctx, W, H, dpr, view, land, s, meta, pulses, now, state) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(land, 0, 0, W, H);
  const dots = cityDots(view, W, H, s, meta).filter((d) => d.inView);
  const sel = new Set(s.sel.city);
  const any = sel.size > 0;

  // Colour says how a city compares with the rest under the current filters: the share of its accounts that pass,
  // against the share that pass overall. Violet is under-represented, blue about even, green over-represented.
  let kept = 0, held = 0;
  for (let i = 0; i < meta.cities.length; i++) { kept += s.city[i]; held += s.city_base[i]; }
  const mean = held ? kept / held : 1;
  const tone = (d) => {
    const idx = mean > 0 && s.city_base[d.i] ? s.city[d.i] / s.city_base[d.i] / mean : 1;
    const t = Math.max(0, Math.min(1, (idx - 0.75) / 0.5));
    return t < 0.5 ? mix(RAMP[0], RAMP[1], t * 2) : mix(RAMP[1], RAMP[2], (t - 0.5) * 2);
  };

  ctx.globalCompositeOperation = "lighter";
  for (const d of dots) {
    if (d.n <= 0) continue;
    const on = !any || sel.has(d.i);
    const a = on ? 1 : 0.28;
    const [r, g2, b] = tone(d);
    const gr = d.r * 2.6;
    const g = ctx.createRadialGradient(d.x, d.y, 0, d.x, d.y, gr);
    g.addColorStop(0, `rgba(${r},${g2},${b},${0.6 * a})`);
    g.addColorStop(0.45, `rgba(${r},${g2},${b},${0.2 * a})`);
    g.addColorStop(1, `rgba(${r},${g2},${b},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(d.x - gr, d.y - gr, 2 * gr, 2 * gr);
  }
  ctx.globalCompositeOperation = "source-over";
  for (const d of dots) {
    const on = !any || sel.has(d.i);
    if (d.n <= 0) {
      ctx.strokeStyle = "rgba(180,200,240,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(d.x, d.y, 2, 0, 6.2832); ctx.stroke();
      continue;
    }
    const [r, g2, b] = tone(d);
    ctx.fillStyle = sel.has(d.i) ? "rgba(253,230,138,0.97)" : `rgba(${r},${g2},${b},${on ? 0.93 : 0.3})`;
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = sel.has(d.i) ? "#fff" : `rgba(255,255,255,${on ? 0.6 : 0.2})`;
    ctx.lineWidth = sel.has(d.i) ? 2 : 1;
    ctx.stroke();
  }

  for (const p of pulses) {
    if (!(p.vis & 8)) continue;
    const k = 1 - (now - p.t0) / PULSE_MS;
    if (k <= 0) continue;
    const d = dots.find((q) => q.i === p.city);
    if (!d) continue;
    ctx.strokeStyle = `rgba(187,247,208,${0.9 * k})`;
    ctx.lineWidth = 2 * k + 0.5;
    ctx.beginPath(); ctx.arc(d.x, d.y, d.r + 22 * (1 - k), 0, 6.2832); ctx.stroke();
  }

  // Names: every dot where there is room for them, otherwise only the chosen and the pointed-at.
  ctx.font = "600 11px system-ui, -apple-system, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const placed = [];
  const order = [...dots].sort((a, b) => (sel.has(b.i) - sel.has(a.i)) || (b.i === state.hover) - (a.i === state.hover) || b.n - a.n);
  for (const d of order) {
    const pointed = d.i === state.hover, chosen = sel.has(d.i);
    if (!(pointed || chosen || state.labelAll)) continue;
    const text = meta.cities[d.i].n + (pointed ? "  " + d.n.toLocaleString("en-US") : "");
    const w = ctx.measureText(text).width + 8;
    let lx = d.x + d.r + 4, ly = d.y;
    if (lx + w > W) lx = d.x - d.r - 4 - w;
    const box = [lx, ly - 8, lx + w, ly + 8];
    if (!pointed && !chosen && placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
    placed.push(box);
    ctx.fillStyle = "rgba(8,12,28,0.62)";
    roundRect(ctx, box[0], box[1], w, 16, 5);
    ctx.fill();
    ctx.fillStyle = pointed || chosen ? "#fff" : "rgba(214,226,255,0.82)";
    ctx.fillText(text, lx + 4, ly + 0.5);
  }
  if (state.hover >= 0) {
    const d = dots.find((q) => q.i === state.hover);
    if (d) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r + 3, 0, 6.2832); ctx.stroke();
    }
  }
}

export function hitCity(view, W, H, s, meta, x, y, slop) {
  let best = -1, bd = Infinity;
  for (const d of cityDots(view, W, H, s, meta)) {
    if (!d.inView) continue;
    const dist = Math.hypot(d.x - x, d.y - y) - Math.max(d.r, 4);
    if (dist < slop && dist < bd) { bd = dist; best = d.i; }
  }
  return best;
}
