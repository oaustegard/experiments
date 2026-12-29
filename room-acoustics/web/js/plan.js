// The floor plan: the map of how even the bass is, drawn in steps like isobars, with the seat, the speaker and the suggested places on it.
import { h } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import htm from "htm";
import { DEPTH, mapAt, onWall, pieceAt, runs, toWall, wallLength } from "./acoustics.js";
const html = htm.bind(h);

export const STEPS = [1.75, 2.25, 2.75, 3.25, 3.75, 4.25, 5];        // dB: where one shade ends and the next begins
export const SHADES = { light: ["#004952", "#00666f", "#397f87", "#5e989e", "#82b0b5", "#a6c7cb", "#cadee0", "#eff5f5"], dark: ["#73eef2", "#5ac4c7", "#4ba4a6", "#3e8688", "#326b6d", "#285254", "#1f3b3c", "#162627"] };
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export function useDark() { const q = globalThis.matchMedia?.("(prefers-color-scheme: dark)"), [d, set] = useState(!!q?.matches); useEffect(() => { const f = () => set(q.matches); q?.addEventListener("change", f); return () => q?.removeEventListener("change", f); }, []); return d; }

/** A floor map in steps, or, for places against a wall or on free-standing furniture, a band along each; what is not to choose from stays pale. */
export function paint(canvas, map, dark) {
  const w = canvas.width, hh = canvas.height, g = canvas.getContext("2d"), img = g.createImageData(w, hh), px = img.data, C = SHADES[dark ? "dark" : "light"].map(rgb), wall = map.type === "wall", L = map.L, soft = 1.2 * (map.sorted.at(-1) - map.sorted[0]) / Math.max(w, 1);
  const by = wall && map.lines.map((_, q) => map.rows.map((r, i) => ({ a: r.along, v: map.ribbon[i], open: r.open, q: r.line })).filter((r) => r.q === q));
  for (let y = 0, o = 0; y < hh; y++) for (let x = 0; x < w; x++, o += 4) {
    const p = [x / (w - 1), y / (hh - 1)]; let v, a = 255;
    if (wall) {
      const d = [p[1] * L[1], (1 - p[0]) * L[0], (1 - p[1]) * L[1], p[0] * L[0]], m0 = [p[0] * L[0], p[1] * L[1]], free = map.lines.findIndex((l, i) => l.wall < 0 && Math.abs(m0[1 - l.a] - l.across) < DEPTH / 2 && m0[l.a] > by[i][0].a - 0.1 && m0[l.a] < by[i].at(-1).a + 0.1), q = free >= 0 ? free : d.indexOf(Math.min(...d)); if (free < 0 && d[q] > DEPTH) continue; const list = by[q], s = m0[map.lines[q].a], t = clamp((s - list[0].a) / (list.at(-1).a - list[0].a)) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(t)), m = list[i], n = list[i + 1];
      const near = t - i < 0.5 ? m : n; v = Number.isFinite(m.v) && Number.isFinite(n.v) ? m.v + (n.v - m.v) * (t - i) : near.v; if (!Number.isFinite(v)) continue; if (!near.open) a = 60;
    } else v = mapAt(map, [p]);
    let k = 0; while (k < STEPS.length && v > STEPS[k]) k++; let c = C[k];
    if (k < STEPS.length && STEPS[k] - v < soft) { const t = 0.5 * (1 - (STEPS[k] - v) / soft); c = c.map((q, i) => q * (1 - t) + C[k + 1][i] * t); } else if (k && v - STEPS[k - 1] < soft) { const t = 0.5 * (1 - (v - STEPS[k - 1]) / soft); c = c.map((q, i) => q * (1 - t) + C[k - 1][i] * t); }
    px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = a;
  }
  g.putImageData(img, 0, 0);
}
/** The distances to measure for a placement: along the wall from the nearest corner, or to the two nearest walls. `off`: how far out speakers against a wall stand; 0 for the seat and a subwoofer. */
export function rulers(at, off, L) {
  const t = at.map((p) => toWall(p, L)), flush = off && at.every((p, i) => { const q = onWall(t[i].wall, t[i].along, off, L); return Math.hypot((p[0] - q[0]) * L[0], (p[1] - q[1]) * L[1]) < 0.03; });
  if (!flush) {
    const two = ([x, y]) => { const l = x <= 0.5, u = y <= 0.5; return [{ dir: "h", x: l ? 0 : x, y, len: l ? x : 1 - x, m: (l ? x : 1 - x) * L[0], from: l ? "left" : "right" }, { dir: "v", x, y: u ? 0 : y, len: u ? y : 1 - y, m: (u ? y : 1 - y) * L[1], from: u ? "top" : "bottom" }]; };
    if (at.length < 2) return two(at[0]); const [p, q] = at, across = Math.abs(p[1] - q[1]) * L[1] < 0.03, down = Math.abs(p[0] - q[0]) * L[0] < 0.03;
    if (across) { const x = Math.min(p[0], q[0]), w = Math.abs(p[0] - q[0]); return [...two([x + w / 2 <= 0.5 ? x : x + w, p[1]]), { dir: "h", x, y: p[1], len: w, m: w * L[0], between: true }]; }
    if (down) { const y = Math.min(p[1], q[1]), w = Math.abs(p[1] - q[1]); return [...two([p[0], y + w / 2 <= 0.5 ? y : y + w]), { dir: "v", x: p[0], y, len: w, m: w * L[1], between: true }]; }
    return [...two(p), ...two(q)];
  }
  const two = at.length > 1 && t[0].wall === t[1].wall; return at.map((p, i) => {
    const v = t[i].wall % 2 === 1, len = wallLength(t[i].wall, L), u = t[i].along / len, start = two ? t[i].along <= t[1 - i].along : u <= 0.5, r = start ? u : 1 - u;
    return { dir: v ? "v" : "h", x: v ? p[0] : start ? 0 : u, y: v ? (start ? 0 : u) : p[1], len: r, m: r * len, wall: t[i].wall, from: v ? (start ? "top" : "bottom") : start ? "left" : "right" }; });
}
const Seat = () => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 10V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3.5 10.5a2 2 0 0 1 4 0V14h9v-3.500a2 2 0 0 1 4 0V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /></svg>`;
const Sub = () => html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="12" cy="12" r="5.500" /><circle cx="12" cy="12" r="1.400" /></svg>`;
const Speaker = () => html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="2.500" width="14" height="19" rx="2" /><circle cx="12" cy="14.500" r="4" /><circle cx="12" cy="6.500" r="1.400" /></svg>`;

/**
 * seat [x, y] and speakers [[x, y], ...] as fractions of the floor; pieces and openings as in acoustics.js; off as in rulers; spots [{ id, at: [[x, y], ...], done }];
 * chosen: a spot's id, "now" or "seat". onMove(name, [x, y], end) with name "seat", "speaker0", "speaker1", "piece0" or "gap0" ...
 */
export function Plan({ size, map, seat, speakers, pieces, openings, spots, chosen, wall, off, sub, tap, busy, stale, length, onMove, onChoose }) {
  const floor = useRef(), canvas = useRef(), drag = useRef(null), dark = useDark(), [said, say] = useState(""), [w, setW] = useState(0), ratio = size[1] / size[0];
  useLayoutEffect(() => { const o = new ResizeObserver(([e]) => setW(e.contentRect.width)); o.observe(floor.current); return () => o.disconnect(); }, []);
  useEffect(() => { if (!map || !w) return; const c = canvas.current, s = Math.min(2, devicePixelRatio || 1) * Math.min(1, 420 / w); c.width = Math.round(w * s); c.height = Math.round(w * ratio * s); paint(c, map, dark); }, [map, w, ratio, dark]);
  const inside = ([x, y]) => [clamp(x, 0.1 / size[0], 1 - 0.1 / size[0]), clamp(y, 0.1 / size[1], 1 - 0.1 / size[1])], where = (e) => { const r = floor.current.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const grip = (name, at, label) => ({
    "aria-label": `${label}. Drag, or use the arrow keys to move it`,
    onPointerDown: (e) => { if (e.button) return; const p = where(e); drag.current = { name, off: [at[0] - p[0], at[1] - p[1]], last: null }; e.currentTarget.setPointerCapture(e.pointerId); if (!/^(piece|gap)/.test(name)) onChoose(name === "seat" ? "seat" : "now"); },
    onPointerMove: (e) => { const d = drag.current; if (!d || d.name !== name) return; const p = where(e); d.last = inside([p[0] + d.off[0], p[1] + d.off[1]]); onMove(name, d.last, false); },
    onLostPointerCapture: () => { const d = drag.current; drag.current = null; if (d?.last) onMove(name, d.last, true); },
    onKeyDown: (e) => { const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!by) return; e.preventDefault(); const q = name.startsWith("piece") ? pieces[+name.slice(5)] : null, k = e.shiftKey || (q?.wall >= 0 && by[1 - (q.wall % 2)]) ? 0.5 : 0.1;      // a small step would leave furniture stuck to its wall
      if (!/^(piece|gap)/.test(name)) onChoose(name === "seat" ? "seat" : "now"); onMove(name, inside([at[0] + by[0] * k / size[0], at[1] + by[1] * k / size[1]]), true); say(`${label} moved`); },
  });
  const pos = (p) => ({ left: `${100 * p[0]}%`, top: `${100 * p[1]}%` }), pick = spots.find((s) => s.id === chosen), pair = speakers.length > 1, shown = pair && wall ? spots.filter((s) => s === pick) : spots, at = chosen === "seat" ? [seat] : chosen === "now" ? speakers : pick?.at;
  const rules = at ? rulers(at, wall && chosen !== "seat" ? off : 0, size) : [], box = (p) => { const v = runs(p) === 1, c = pieceAt(p, size), d = DEPTH / (v ? size[0] : size[1]), n = p.width / (v ? size[1] : size[0]); return v ? { left: c[0] - d / 2, top: c[1] - n / 2, width: d, height: n } : { left: c[0] - n / 2, top: c[1] - d / 2, width: n, height: d }; };
  const side = (p) => (p.wall >= 0 ? p.wall : p.turn ? (seat[0] > p.at[0] ? 1 : 3) : seat[1] > p.at[1] ? 2 : 0), hole = (o) => { const n = 100 * o.width / wallLength(o.wall, size), a = 100 * o.u - n / 2; return o.wall % 2 ? { top: `${a}%`, height: `${n}%` } : { left: `${a}%`, width: `${n}%` }; };      // the side a handle hangs on, as if from that wall: away from the seat
  const nearest = (p) => { let b = 0; speakers.forEach((q, i) => { if (Math.hypot((q[0] - p[0]) * size[0], (q[1] - p[1]) * size[1]) < Math.hypot((speakers[b][0] - p[0]) * size[0], (speakers[b][1] - p[1]) * size[1])) b = i; }); return `speaker${b}`; };
  const marks = [seat, ...speakers, ...shown.flatMap((q) => q.at)], along = (r) => {                                        // where on its line a label is clear of the marks, on a floor drawn 280 px wide
    const v = r.dir === "v", off = v ? (r.x > 0.85 ? -42 : 42) : r.y < 0.9 ? 24 : -24, gap = (t) => Math.min(...marks.map(([x, y]) => Math.max(Math.abs((v ? r.x * 280 + off : (r.x + t * r.len) * 280) - x * 280) / 46, Math.abs((v ? r.y + t * r.len : r.y + off / (280 * ratio)) - y) * 280 * ratio / 30)));
    return [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 1].reduce((a, b) => (gap(a) >= 1 || gap(b) <= gap(a) ? a : b)); };
  return html`<div class="plan" data-busy=${stale ? "yes" : "no"} style=${{ "--ratio": ratio, "--fit": Math.min(1, 1.5 / ratio) }}>
    <span class="side top">${length(size[0])}</span><span class="side edge">${length(size[1])}</span>
    <div class="floor" ref=${floor} onClick=${(e) => { if (e.target === canvas.current || e.target === floor.current) { const p = inside(where(e)), name = tap === "seat" ? "seat" : nearest(p); onMove(name, p, true); onChoose(tap === "seat" ? "seat" : "now"); } }}>
      <canvas ref=${canvas} class=${busy ? "stale" : ""} role="img" aria-label="Map of the room: the stronger the colour, the more even the bass"></canvas>
      ${pieces.map((p, i) => { const b = box(p), c = [b.left + b.width / 2, b.top + b.height / 2], h = [[c[0], b.top + b.height], [b.left, c[1]], [c[0], b.top], [b.left + b.width, c[1]]][side(p)]; return html`<div class="piece" key=${`p${i}`} style=${Object.fromEntries(Object.entries(b).map(([k, v]) => [k, `${100 * v}%`]))}></div><button type="button" key=${`h${i}`} class=${`tab w${side(p)}`} style=${pos(h)} ...${grip(`piece${i}`, c, `Furniture ${i + 1}`)}></button>`; })}
      ${openings.map((o, i) => { const c = onWall(o.wall, o.u * wallLength(o.wall, size), 0, size); return html`<div class=${`gap w${o.wall}`} key=${`g${i}`} style=${hole(o)}></div><button type="button" key=${`k${i}`} class=${`tab way w${o.wall}`} style=${pos(c)} ...${grip(`gap${i}`, c, `Opening ${i + 1}`)}></button>`; })}
      ${rules.map((r, i) => html`<span key=${`r${i}`} class=${`rule ${r.dir} ${r.wall != null ? "wall" : ""} ${r.y < 0.12 || (r.dir === "h" && r.wall == null && r.y < 0.9) ? "below" : ""} ${r.x > 0.85 ? "before" : ""}`} style=${{ left: `${100 * r.x}%`, top: `${100 * r.y}%`, [r.dir === "h" ? "width" : "height"]: `${100 * r.len}%`, "--t": `${100 * along(r)}%` }}><i>${length(r.m)}</i></span>`)}
      ${shown.flatMap((s) => s.at.map((p, i) => html`<button key=${`${s.id}${i}`} type="button" class=${`spot ${s.done ? "done" : ""}`} style=${pos(p)} aria-pressed=${chosen === s.id} aria-label=${`Suggested place ${s.id}`} onClick=${() => onChoose(s.id)}>${s.id}</button>`))}
      ${speakers.map((p, i) => html`<button type="button" key=${`s${i}`} class="thing speaker" style=${pos(p)} aria-pressed=${chosen === "now"} ...${grip(`speaker${i}`, p, pair ? `Speaker ${i + 1}` : sub ? "Your subwoofer" : "Your speaker")}><${sub ? Sub : Speaker} /></button>`)}
      <button type="button" class="thing seat" style=${pos(seat)} aria-pressed=${chosen === "seat"} ...${grip("seat", seat, "Your seat")}><${Seat} /></button>
    </div><span class="unseen" aria-live="polite">${said}</span></div>`;
}
export function Legend() {
  const dark = useDark(), C = SHADES[dark ? "dark" : "light"]; return html`<div class="legend"><span>even bass</span><ol aria-label="Shades of the map, in dB">${C.map((c, i) => html`<li style=${{ background: c }}>${i < STEPS.length ? html`<small>${STEPS[i]}</small>` : ""}</li>`)}</ol><span>uneven</span></div>`;
}
