// The map. Four stacked canvases (light beams, a blurred copy of the seats for the glow, the seats, and an overlay
// for the stage, labels, rings and refusals). The seat layer is drawn straight from the Rust ViewModel's per-seat
// byte arrays, read in place from WASM memory each frame: at overview zoom every seat is a pixel block written
// into one Uint32Array, so 60,000 seats cost a few milliseconds and no JSON.

export const TIER_COLORS = ["#ff3d8f", "#c24dff", "#4f86ff", "#18d4f2", "#2ee6a8"];
const BG = [8, 10, 20];
const SOLD_RGB = [44, 51, 78];
const AMBER = [255, 176, 32];
const CART = [150, 245, 255];
const BOUGHT = [255, 238, 150];
const DOT_AT = 5; // CSS px per world unit from which seats are drawn as round dots instead of pixel blocks
const TAU = Math.PI * 2;

const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
const pack = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
const css = ([r, g, b]) => `rgb(${r},${g},${b})`;
const ease = (p) => 1 - Math.pow(1 - p, 3);

// Palette: 0-4 bright by tier, 5-9 dimmed (filtered out), 10-14 muted (lit but locked), 15 sold, 16-23 held pulse,
// 24 in my cart, 25 bought by me.
const COLORS = [];
TIER_COLORS.forEach((c) => COLORS.push(rgb(c)));
TIER_COLORS.forEach((c) => COLORS.push(mix(BG, rgb(c), 0.2)));
TIER_COLORS.forEach((c) => COLORS.push(mix(mix(rgb(c), [110, 116, 140], 0.55), BG, 0.3)));
COLORS.push(SOLD_RGB);
for (let k = 0; k < 8; k++) COLORS.push(mix(BG, AMBER, 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((k / 8) * TAU))));
COLORS.push(CART, BOUGHT);
const PAL = Uint32Array.from(COLORS.map(pack));
const PAL_CSS = COLORS.map(css);

// The state byte (bits: 0-1 status, 4 lit, 8 locked, 16 pending, 32 bought) -> palette base, tier flag, paint pass.
const LUT_BASE = new Uint8Array(64), LUT_TIER = new Uint8Array(64), LUT_PASS = new Uint8Array(64);
for (let s = 0; s < 64; s++) {
  const st = s & 3, lit = s & 4, locked = s & 8;
  if (st === 0) {
    if (lit) { LUT_BASE[s] = locked ? 10 : 0; LUT_PASS[s] = 1; } else { LUT_BASE[s] = 5; LUT_PASS[s] = 0; }
    LUT_TIER[s] = 1;
  } else if (st === 1) { LUT_BASE[s] = 16; LUT_PASS[s] = 1; }
  else if (st === 2) { LUT_BASE[s] = 15; LUT_PASS[s] = 0; }
  else { LUT_BASE[s] = s & 32 ? 25 : 24; LUT_PASS[s] = 1; }
}

function flash(c, h) {
  let r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
  r += ((255 - r) * h) >> 8; g += ((255 - g) * h) >> 8; b += ((255 - b) * h) >> 8;
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

function layer(cls) {
  const c = document.createElement("canvas");
  c.className = "layer " + cls;
  return c;
}

export class MapView {
  constructor(host, vm, hooks = {}) {
    this.host = host;
    this.vm = vm;
    this.hooks = hooks;
    this.lay = vm.layout;
    this.bg = layer("bg");
    this.seats = layer("seats");
    this.glow = layer("glow");
    this.fxc = layer("fx");
    host.append(this.bg, this.glow, this.seats, this.fxc);
    this.bctx = this.bg.getContext("2d");
    this.sctx = this.seats.getContext("2d");
    this.gctx = this.glow.getContext("2d");
    this.fctx = this.fxc.getContext("2d");
    this.gctx.imageSmoothingQuality = "medium";
    // The glow is a blurred copy of the seats at a quarter of the size. Blurring 70,000 pixels in the canvas is far
    // cheaper than blurring the full-size layer in CSS; browsers without canvas filters fall back to the CSS blur.
    this.canvasFilter = "filter" in this.gctx;
    if (this.canvasFilter) this.gctx.filter = "blur(2.6px) saturate(1.8) brightness(2.1)"; else this.glow.classList.add("css-filter");
    this.safe = { l: 0, t: 0, r: 0, b: 0 };
    this.scale = 1; this.ox = 0; this.oy = 0; this.fitScale = 1;
    this.userView = false;
    this.anim = null;
    this.overlay = { sel: -1, block: [], hover: -1, cart: [], pending: [] };
    this.fxs = [];
    this.shockAt = 0;
    this.frames = [];
    this.adaptN = 0;
    this.buckets = Array.from({ length: PAL.length }, () => []);
    this.pointer = null;
    this.hoverId = -1;
    this.glowOn = new URLSearchParams(location.search).get("glow") !== "0";
    if (!this.glowOn) this.glow.style.display = "none";
    this.resize();
    this.bind();
    new ResizeObserver(() => this.resize()).observe(host);
  }

  // ------------------------------------------------------------ geometry of the view

  resize() {
    const r = this.host.getBoundingClientRect();
    this.cw = Math.max(1, Math.round(r.width));
    this.ch = Math.max(1, Math.round(r.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    this.W = Math.round(this.cw * this.dpr);
    this.H = Math.round(this.ch * this.dpr);
    for (const c of [this.seats, this.fxc]) { c.width = this.W; c.height = this.H; }
    this.bw = Math.ceil(this.cw / 2); this.bh = Math.ceil(this.ch / 2);
    this.bg.width = this.bw; this.bg.height = this.bh;
    this.gw = Math.ceil(this.W / 4); this.gh = Math.ceil(this.H / 4);
    this.glow.width = this.gw; this.glow.height = this.gh;
    this.img = this.sctx.createImageData(this.W, this.H);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.computeFit();
    if (!this.userView) this.snapToFit();
  }

  setSafe(l, t, r, b) {
    this.safe = { l, t, r, b };
    this.computeFit();
    if (!this.userView) this.snapToFit();
  }

  computeFit() {
    const [x0, y0, x1, y1] = this.lay.bounds;
    const W = Math.max(50, this.cw - this.safe.l - this.safe.r), H = Math.max(50, this.ch - this.safe.t - this.safe.b);
    const bw = x1 - x0 + 12, bh = y1 - y0 + 12;
    this.fitScale = Math.min(W / bw, H / bh);
    this.fit = {
      s: this.fitScale,
      ox: this.safe.l + (W - (x1 - x0) * this.fitScale) / 2 - x0 * this.fitScale,
      oy: this.safe.t + (H - (y1 - y0) * this.fitScale) / 2 - y0 * this.fitScale,
    };
  }

  snapToFit() { this.scale = this.fit.s; this.ox = this.fit.ox; this.oy = this.fit.oy; this.anim = null; }

  reset() { this.userView = false; this.animateTo(this.fit.s, this.fit.ox, this.fit.oy); }

  animateTo(s, ox, oy, dur = 420) {
    this.anim = { t0: performance.now(), dur, from: [Math.log(this.scale), this.ox, this.oy], to: [Math.log(s), ox, oy] };
  }

  stepAnim() {
    const a = this.anim;
    if (!a) return;
    const p = Math.min(1, (performance.now() - a.t0) / a.dur), e = ease(p);
    this.scale = Math.exp(a.from[0] + (a.to[0] - a.from[0]) * e);
    this.ox = a.from[1] + (a.to[1] - a.from[1]) * e;
    this.oy = a.from[2] + (a.to[2] - a.from[2]) * e;
    if (p >= 1) this.anim = null;
  }

  zoomAt(factor, px, py) {
    const s = Math.min(60, Math.max(this.fitScale * 0.85, this.scale * factor));
    const f = s / this.scale;
    this.ox = px - (px - this.ox) * f;
    this.oy = py - (py - this.oy) * f;
    this.scale = s;
    this.anim = null;
    this.userView = true;
  }

  // Put a seat at the centre of the free area (the part of the map not under a panel) at zoom `s`.
  focus(id, s) {
    const v = this.vm.views();
    const cx = (this.safe.l + (this.cw - this.safe.r)) / 2, cy = (this.safe.t + (this.ch - this.safe.b)) / 2;
    s = Math.max(s, this.scale);
    this.userView = true;
    this.animateTo(s, cx - v.x[id] * s, cy - v.y[id] * s);
  }

  project(id) {
    const v = this.vm.views();
    return { x: this.ox + v.x[id] * this.scale, y: this.oy + v.y[id] * this.scale };
  }

  pickAt(px, py, touch) {
    const wx = (px - this.ox) / this.scale, wy = (py - this.oy) / this.scale;
    return this.vm.pick(wx, wy, Math.max(0.6, (touch ? 16 : 6) / this.scale));
  }

  // ------------------------------------------------------------ pointer input

  bind() {
    const h = this.host;
    const ptrs = new Map();
    let moved = false, d0 = 0, s0 = 1, tapT = 0;
    const rel = (e) => { const r = h.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    h.addEventListener("pointerdown", (e) => {
      h.setPointerCapture(e.pointerId);
      const p = rel(e);
      ptrs.set(e.pointerId, { ...p, sx: p.x, sy: p.y });
      if (ptrs.size === 1) { moved = false; tapT = performance.now(); }
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        d0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; s0 = this.scale; moved = true;
      }
    });
    h.addEventListener("pointermove", (e) => {
      const p = rel(e);
      const q = ptrs.get(e.pointerId);
      if (!q) {
        if (e.pointerType === "mouse") this.pointer = { ...p, touch: false };
        return;
      }
      const dx = p.x - q.x, dy = p.y - q.y;
      q.x = p.x; q.y = p.y;
      if (ptrs.size === 1) {
        if (!moved && Math.hypot(p.x - q.sx, p.y - q.sy) > 6) moved = true;
        if (moved) { this.ox += dx; this.oy += dy; this.userView = true; this.anim = null; }
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const s = Math.min(60, Math.max(this.fitScale * 0.85, s0 * (d / d0)));
        const f = s / this.scale;
        this.ox = mx - (mx - this.ox) * f + dx / 2;
        this.oy = my - (my - this.oy) * f + dy / 2;
        this.scale = s; this.userView = true; this.anim = null;
      }
    });
    const up = (e) => {
      const q = ptrs.get(e.pointerId);
      ptrs.delete(e.pointerId);
      if (q && !moved && ptrs.size === 0 && e.type === "pointerup" && performance.now() - tapT < 700) {
        const touch = e.pointerType !== "mouse";
        const id = this.pickAt(q.x, q.y, touch);
        this.hooks.onTap && this.hooks.onTap(id, { x: q.x, y: q.y, touch });
      }
    };
    h.addEventListener("pointerup", up);
    h.addEventListener("pointercancel", up);
    h.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") this.pointer = null; });
    h.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = rel(e);
      this.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), p.x, p.y);
    }, { passive: false });
    h.addEventListener("dblclick", (e) => { const p = rel(e); this.zoomAt(2.2, p.x, p.y); });
  }

  // ------------------------------------------------------------ effects the page asks for

  addFx(kind, seat, text) { this.fxs.push({ kind, seat, text, t0: performance.now() }); if (this.fxs.length > 40) this.fxs.shift(); }
  shock() { this.shockAt = performance.now(); }

  // ------------------------------------------------------------ drawing

  frame(t) {
    const t0 = performance.now();
    this.stepAnim();
    const v = this.vm.views();
    if (this.pointer) {
      const id = this.pickAt(this.pointer.x, this.pointer.y, false);
      this.hoverId = id;
      this.hooks.onHover && this.hooks.onHover(id, this.pointer.x, this.pointer.y);
    } else if (this.hoverId !== -1) {
      this.hoverId = -1;
      this.hooks.onHover && this.hooks.onHover(-1, 0, 0);
    }
    this.drawBg(t);
    const dots = this.scale >= DOT_AT;
    if (dots) this.drawDots(v, t); else this.drawPixels(v, t);
    if (this.glowOn) {
      this.gctx.clearRect(0, 0, this.gw, this.gh);
      this.gctx.drawImage(this.seats, 0, 0, this.gw, this.gh);
    }
    this.drawFx(v, t);
    const ms = performance.now() - t0;
    this.frames.push(ms);
    if (this.frames.length > 600) this.frames.splice(0, 300);
    // A slow device draws at a lower resolution rather than a lower frame rate.
    if (++this.adaptN % 90 === 0 && this.dpr > 1 && this.medianFrame(60) > 9) { this.dprCap = Math.max(1, this.dpr - 0.5); this.resize(); }
    this.last = { ms, dots };
    return ms;
  }

  drawBg(t) {
    const c = this.bctx;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, this.bw, this.bh);
    const sc = this.scale * 0.5, ox = this.ox * 0.5, oy = this.oy * 0.5;
    const halo = c.createRadialGradient(ox, oy + 8 * sc, 10 * sc, ox, oy + 8 * sc, 235 * sc);
    halo.addColorStop(0, "rgba(96,52,200,0.30)");
    halo.addColorStop(0.6, "rgba(40,30,120,0.16)");
    halo.addColorStop(1, "rgba(8,10,20,0)");
    c.fillStyle = halo;
    c.fillRect(0, 0, this.bw, this.bh);
    c.globalCompositeOperation = "lighter";
    const stage = this.lay.stage;
    const cols = ["255,61,143", "24,212,242", "194,77,255", "255,176,32", "79,134,255"];
    for (let i = 0; i < 5; i++) {
      const ax = ox + (stage[0] + 10 + i * 12) * sc, ay = oy + stage[3] * sc;
      const ang = Math.PI / 2 + Math.sin(t * 0.00055 + i * 1.7) * 0.5 + (i - 2) * 0.16;
      const len = 215 * sc, wd = 30 * sc;
      const ex = ax + Math.cos(ang) * len, ey = ay + Math.sin(ang) * len;
      const nx = -Math.sin(ang) * wd, ny = Math.cos(ang) * wd;
      const g = c.createLinearGradient(ax, ay, ex, ey);
      g.addColorStop(0, `rgba(${cols[i]},0.30)`);
      g.addColorStop(1, `rgba(${cols[i]},0)`);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(ax - 1.5 * sc, ay); c.lineTo(ax + 1.5 * sc, ay);
      c.lineTo(ex + nx, ey + ny); c.lineTo(ex - nx, ey - ny);
      c.closePath(); c.fill();
    }
  }

  drawPixels(v, t) {
    const { W, H, buf } = this;
    buf.fill(0);
    const k = this.scale * this.dpr, ox = this.ox * this.dpr, oy = this.oy * this.dpr;
    const s = Math.max(1, Math.floor(k * 0.9 + 0.35));
    const { state, heat, x, y, tier } = v;
    const n = state.length;
    const amberAt = (t * 0.012) | 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const st = state[i] & 63, h = heat[i];
        if ((h ? 1 : LUT_PASS[st]) !== pass) continue;
        const px = (ox + x[i] * k) | 0, py = (oy + y[i] * k) | 0;
        if (px < 0 || py < 0 || px + s > W || py + s > H) continue;
        const b = LUT_BASE[st];
        let c = b === 16 ? PAL[16 + ((amberAt + i) & 7)] : PAL[b + LUT_TIER[st] * tier[i]];
        if (h) c = flash(c, h);
        if (s === 1) buf[py * W + px] = c;
        else if (s === 2) { const o = py * W + px; buf[o] = c; buf[o + 1] = c; buf[o + W] = c; buf[o + W + 1] = c; }
        else for (let dy = 0; dy < s; dy++) { const o = (py + dy) * W + px; for (let dx = 0; dx < s; dx++) buf[o + dx] = c; }
      }
    }
    this.sctx.putImageData(this.img, 0, 0);
  }

  drawDots(v, t) {
    const ctx = this.sctx, { W, H, buckets } = this;
    ctx.clearRect(0, 0, W, H);
    const k = this.scale * this.dpr, ox = this.ox * this.dpr, oy = this.oy * this.dpr;
    const r = Math.max(1.2, k * 0.4);
    const { state, heat, x, y, tier } = v;
    const n = state.length;
    for (const b of buckets) b.length = 0;
    const hot = [];
    const amberAt = (t * 0.012) | 0;
    for (let i = 0; i < n; i++) {
      const px = ox + x[i] * k, py = oy + y[i] * k;
      if (px < -r || py < -r || px > W + r || py > H + r) continue;
      const st = state[i] & 63, b = LUT_BASE[st];
      const ci = b === 16 ? 16 + ((amberAt + i) & 7) : b + LUT_TIER[st] * tier[i];
      buckets[ci].push(px, py);
      if (heat[i]) hot.push(px, py, heat[i]);
    }
    for (let ci = 0; ci < buckets.length; ci++) {
      const b = buckets[ci];
      if (!b.length) continue;
      ctx.fillStyle = PAL_CSS[ci];
      ctx.beginPath();
      for (let j = 0; j < b.length; j += 2) { ctx.moveTo(b[j] + r, b[j + 1]); ctx.arc(b[j], b[j + 1], r, 0, TAU); }
      ctx.fill();
    }
    for (let j = 0; j < hot.length; j += 3) {
      ctx.fillStyle = `rgba(255,255,255,${hot[j + 2] / 255})`;
      ctx.beginPath(); ctx.arc(hot[j], hot[j + 1], r * 1.15, 0, TAU); ctx.fill();
    }
  }

  drawFx(v, t) {
    const c = this.fctx, dpr = this.dpr, S = this.scale, ox = this.ox, oy = this.oy;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, this.cw, this.ch);
    const now = performance.now();
    const sx = (wx) => ox + wx * S, sy = (wy) => oy + wy * S;

    // the stage
    const st = this.lay.stage;
    const x0 = sx(st[0]), y0 = sy(st[1]), w = (st[2] - st[0]) * S, h = (st[3] - st[1]) * S;
    const g = c.createLinearGradient(x0, y0, x0 + w, y0);
    g.addColorStop(0, "#ff3d8f"); g.addColorStop(0.5, "#7a3cff"); g.addColorStop(1, "#18d4f2");
    c.save();
    c.shadowColor = "rgba(160,90,255,0.9)"; c.shadowBlur = 24;
    c.fillStyle = g;
    c.beginPath(); c.roundRect(x0, y0, w, h, Math.max(2, 3 * S)); c.fill();
    c.restore();
    c.fillStyle = "rgba(255,255,255,0.92)";
    c.font = `700 ${Math.max(8, Math.min(20, 5.2 * S))}px system-ui, sans-serif`;
    c.textAlign = "center"; c.textBaseline = "middle";
    if (S > 1.1) c.fillText("S T A G E", x0 + w / 2, y0 + h / 2 + 0.5);

    // ring tags at overview zoom, section numbers when zoomed in
    const tagA = Math.max(0, Math.min(1, (4.5 - S) / 2));
    if (tagA > 0) {
      c.globalAlpha = tagA;
      c.font = "600 11px system-ui, sans-serif";
      for (const [label, wy] of [["FLOOR", 12], ["100s", 88], ["200s", 118], ["300s", 150]]) {
        const tw = c.measureText(label).width + 14, tx = sx(0), ty = sy(wy);
        c.fillStyle = "rgba(6,8,18,0.72)";
        c.beginPath(); c.roundRect(tx - tw / 2, ty - 9, tw, 18, 9); c.fill();
        c.fillStyle = "#dfe6ff";
        c.fillText(label, tx, ty + 0.5);
      }
      c.globalAlpha = 1;
    }
    const labA = Math.max(0, Math.min(0.85, (S - 3.2) / 3));
    if (labA > 0) {
      c.globalAlpha = labA;
      c.font = `700 ${Math.max(9, Math.min(24, S * 2.6))}px system-ui, sans-serif`;
      c.fillStyle = "#ffffff";
      for (const s of this.lay.sections) {
        const px = sx(s.x), py = sy(s.y);
        if (px < -30 || py < -30 || px > this.cw + 30 || py > this.ch + 30) continue;
        c.fillText(s.l, px, py);
      }
      c.globalAlpha = 1;
    }

    // the gates-open shockwave
    if (this.shockAt) {
      const p = (now - this.shockAt) / 1700;
      if (p >= 1) this.shockAt = 0;
      else {
        const rr = ease(p) * 250 * S, a = (1 - p) * 0.9;
        c.lineWidth = 2 + 10 * (1 - p);
        c.strokeStyle = `rgba(255,255,255,${a})`;
        c.beginPath(); c.ellipse(sx(0), sy(-62), rr, rr * 0.84, 0, 0, TAU); c.stroke();
        c.lineWidth = 2 + 4 * (1 - p);
        c.strokeStyle = `rgba(255,61,143,${a * 0.8})`;
        c.beginPath(); c.ellipse(sx(0), sy(-62), rr * 0.93, rr * 0.93 * 0.84, 0, 0, TAU); c.stroke();
      }
    }

    // the user's seats, pending commands, hover and selection
    const o = this.overlay;
    const ring = Math.max(3, Math.min(14, S * 0.9));
    const dot = (id) => [sx(v.x[id]), sy(v.y[id])];
    c.lineWidth = 1.5;
    for (const id of o.cart) {
      const [px, py] = dot(id);
      const a = 0.55 + 0.45 * Math.sin(t * 0.006);
      c.strokeStyle = `rgba(150,245,255,${a})`;
      c.beginPath(); c.arc(px, py, ring + 2, 0, TAU); c.stroke();
    }
    for (const id of o.pending) {
      const [px, py] = dot(id);
      c.strokeStyle = "rgba(255,255,255,0.9)";
      c.setLineDash([3, 3]);
      c.lineDashOffset = -t * 0.02;
      c.beginPath(); c.arc(px, py, ring + 3, 0, TAU); c.stroke();
    }
    c.setLineDash([]);
    if (o.hover >= 0 && o.hover !== o.sel) {
      const [px, py] = dot(o.hover);
      c.strokeStyle = "rgba(255,255,255,0.8)";
      c.beginPath(); c.arc(px, py, ring, 0, TAU); c.stroke();
    }
    if (o.sel >= 0) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 0.008);
      c.strokeStyle = "#ffffff"; c.lineWidth = 2;
      for (const id of o.block) {
        const [px, py] = dot(id);
        c.globalAlpha = 0.9;
        c.beginPath(); c.arc(px, py, Math.max(2.5, S * 0.55), 0, TAU); c.stroke();
      }
      const [px, py] = dot(o.sel);
      c.globalAlpha = pulse;
      c.strokeStyle = "#ffffff"; c.lineWidth = 2.5;
      c.beginPath(); c.arc(px, py, ring + 3, 0, TAU); c.stroke();
      c.lineWidth = 1.5;
      c.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(px + dx * (ring + 5), py + dy * (ring + 5)); c.lineTo(px + dx * (ring + 12), py + dy * (ring + 12)); }
      c.stroke();
      c.globalAlpha = 1;
    }

    // refusals and confirmations play out at the seat
    c.font = "700 12px system-ui, sans-serif";
    this.fxs = this.fxs.filter((f) => now - f.t0 < 2600);
    for (const f of this.fxs) {
      const p = (now - f.t0) / 2600;
      const [px0, py0] = dot(f.seat);
      const bad = f.kind === "refused";
      const col = bad ? "255,64,64" : f.kind === "bought" ? "255,224,110" : "70,255,190";
      const shake = bad && p < 0.2 ? Math.sin(p * 120) * 4 * (1 - p / 0.2) : 0;
      const px = px0 + shake, py = py0;
      const rr = ring + 4 + ease(Math.min(1, p * 2.2)) * 26;
      c.lineWidth = 3 * (1 - p) + 1;
      c.strokeStyle = `rgba(${col},${Math.max(0, 1 - p * 1.6)})`;
      c.beginPath(); c.arc(px, py, rr, 0, TAU); c.stroke();
      if (p < 0.5) {
        c.fillStyle = `rgba(${col},${0.95 - p})`;
        c.beginPath(); c.arc(px, py, Math.max(3, S * 0.7), 0, TAU); c.fill();
      }
      const a = p < 0.8 ? 1 : (1 - p) / 0.2;
      const text = f.text, tw = c.measureText(text).width + 16;
      const ty = py - 26 - ease(p) * 16;
      const tx = Math.min(this.cw - tw / 2 - 6, Math.max(tw / 2 + 6, px));
      c.globalAlpha = a;
      c.fillStyle = bad ? "rgba(70,8,16,0.92)" : "rgba(6,50,40,0.92)";
      c.strokeStyle = `rgba(${col},0.9)`; c.lineWidth = 1.5;
      c.beginPath(); c.roundRect(tx - tw / 2, ty - 11, tw, 22, 11); c.fill(); c.stroke();
      c.fillStyle = "#fff";
      c.fillText(text, tx, ty + 0.5);
      c.globalAlpha = 1;
    }
  }

  // The median of the last `n` frames, in ms.
  medianFrame(n = 120) {
    const a = this.frames.slice(-n).sort((p, q) => p - q);
    return a.length ? a[a.length >> 1] : 0;
  }
}
