// A small line chart over frequency: level in dB against Hz on a log scale, with a crosshair that reads every line at once.
import { h } from "preact";
import { useState, useRef } from "preact/hooks";
import htm from "htm";
const html = htm.bind(h), W = 640, H = 300, L = 44, R = 12, T = 14, B = 34;

/** lines: [{ name, kind, hz: [], db: [], sure?: [] }]; sure below 0.3 leaves a gap. marks: [{ hz, text }] under the lines. */
export function Chart({ lines, from, to, label, marks = [] }) {
  const [at, setAt] = useState(null), box = useRef(), all = lines.flatMap((l) => l.db.filter((_, i) => l.hz[i] >= from && l.hz[i] <= to && (l.sure?.[i] ?? 1) > 0.3)), top = Math.ceil((Math.max(...all) + 1) / 5) * 5, low = Math.min(top - 20, Math.floor((Math.min(...all) - 1) / 5) * 5);
  const x = (f) => L + (W - L - R) * Math.log(f / from) / Math.log(to / from), y = (v) => T + (H - T - B) * (top - v) / (top - low), ticks = [20, 30, 40, 60, 80, 100, 150, 200, 300].filter((f) => f > from * 1.05 && f <= to), levels = []; for (let v = low; v <= top; v += top - low > 40 ? 10 : 5) levels.push(v);
  const path = (l) => { let d = "", pen = false; l.hz.forEach((f, i) => { if (f < from || f > to) return; const on = (l.sure?.[i] ?? 1) > 0.3; d += on ? `${pen ? "L" : "M"}${x(f).toFixed(1)} ${y(l.db[i]).toFixed(1)}` : ""; pen = on; }); return d; };
  const read = (e) => { const r = box.current.getBoundingClientRect(), u = (e.clientX - r.left) / r.width * W; setAt(Math.min(to, Math.max(from, from * (to / from) ** ((u - L) / (W - L - R))))); };
  const value = (l, f) => { let b = 0; l.hz.forEach((g, i) => { if (Math.abs(Math.log(g / f)) < Math.abs(Math.log(l.hz[b] / f))) b = i; }); return (l.sure?.[b] ?? 1) > 0.3 ? l.db[b] : null; };
  const said = (v) => (v == null ? "no reading" : `${v > 0 ? "+" : v < 0 ? "\u2212" : ""}${Math.abs(v).toFixed(1)} dB`);
  return html`<figure class="chart">
    <figcaption>${lines.map((l) => html`<span class=${`key ${l.kind}`}>${l.name}${at ? html` <b>${said(value(l, at))}</b>` : ""}</span>`)}<span class="at">${at ? `${at.toFixed(0)} Hz` : ""}</span></figcaption>
    <svg ref=${box} viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${label} onPointerMove=${read} onPointerDown=${read} onPointerLeave=${() => setAt(null)}>
      ${levels.map((v) => html`<g class="grid"><line x1=${L} x2=${W - R} y1=${y(v)} y2=${y(v)} class=${v === 0 ? "zero" : ""} /><text x=${L - 7} y=${y(v) + 5} text-anchor="end">${v < 0 ? "\u2212" + -v : v}</text></g>`)}
      ${ticks.map((f) => html`<text class="tick" x=${x(f)} y=${H - 10} text-anchor=${f > 0.95 * to ? "end" : "middle"}>${f}</text>`)}<text class="tick" x=${L - 7} y=${H - 10} text-anchor="end">Hz</text>
      ${marks.map((m) => html`<g class="mark"><line x1=${x(m.hz)} x2=${x(m.hz)} y1=${T} y2=${H - B} /><text x=${x(m.hz)} y=${H - B - 8} text-anchor=${m.hz > 0.75 * to ? "end" : "start"} dx=${m.hz > 0.75 * to ? -5 : 5}>${m.text}</text></g>`)}
      ${lines.map((l) => html`<path class=${`line ${l.kind}`} d=${path(l)} />`)}
      ${at && html`<line class="cross" x1=${x(at)} x2=${x(at)} y1=${T} y2=${H - B} />`}
    </svg></figure>`;
}
export function Table({ lines, from, to, head }) {
  const f = lines[0].hz.filter((v, i) => v >= from && v <= to && i % 4 === 0); return html`<details class="table"><summary>The same numbers as a table</summary><div class="scroll"><table><thead><tr><th scope="col">${head}</th>${lines.map((l) => html`<th scope="col">${l.name}, dB</th>`)}</tr></thead><tbody>${f.map((v) => { const i = lines[0].hz.indexOf(v); return html`<tr><th scope="row">${v.toFixed(0)}</th>${lines.map((l) => html`<td>${(l.sure?.[i] ?? 1) > 0.3 ? l.db[i].toFixed(1) : "\u2013"}</td>`)}</tr>`; })}</tbody></table></div></details>`;
}
