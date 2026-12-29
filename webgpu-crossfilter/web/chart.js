// The two kinds of chart: a histogram you drag across, and a list of values you pick from.
import { html } from "htm/preact";
import { useRef, useState } from "preact/hooks";
import { MISSING, barCount, barRange, count, positionOf, short, show, showRange, ticks, valueAt } from "./spec.js";

const H = 108, HEAD = 15, GRAB = 14;                        // HEAD: room above the bars for the scale's label
const sum = (a, n) => { let s = 0; for (let i = 0; i < n; i++) s += a[i]; return s; };

// Labels near an edge are pushed inwards; one that would then touch its neighbour is left out.
function place(list, bw, w) {
  let end = -Infinity;
  return list.map(([p, label]) => { const x = p * bw, long = label.length * 6.4, anchor = x < 14 ? "start" : x > w - 18 ? "end" : "middle", from = x - (anchor === "start" ? 0 : anchor === "end" ? long : long / 2); return { x, label, anchor, from, to: from + long }; })
    .filter((t, i, all) => { const next = all[i + 1]; if (t.from < end + 4 || (i === 0 && next && t.to + 4 > next.from)) return false; end = t.to; return true; });
}
export function Histogram({ col, now, all, filter, active, width, onFilter }) {
  const n = barCount(col.bins), w = width, bw = w / n, gap = bw > 5 ? 1.5 : bw > 3 ? 1 : 0.5;
  const [hover, setHover] = useState(null), drag = useRef(null), svg = useRef();
  const nowSum = sum(now, n), allSum = sum(all, n), share = allSum ? nowSum / allSum : 0;
  let top = 1; for (let i = 0; i < n; i++) top = Math.max(top, now[i], active ? all[i] * share : 0);
  const y = (v) => H - (v / top) * (H - HEAD);
  let bars = "", marks = "";
  for (let i = 0; i < n; i++) {
    const x0 = i * bw + gap / 2, x1 = (i + 1) * bw - gap / 2, r = Math.min(2, (x1 - x0) / 2);
    if (now[i]) { const h = Math.min(y(now[i]), H - 1.5), k = Math.min(r, H - h); bars += `M${x0.toFixed(1)} ${H}V${(h + k).toFixed(1)}q0 ${-k} ${r} ${-k}H${(x1 - r).toFixed(1)}q${r} 0 ${r} ${k}V${H}z`; }
    if (active && all[i]) marks += `M${(i * bw).toFixed(1)} ${y(all[i] * share).toFixed(1)}h${bw.toFixed(1)}`;
  }
  const a = filter ? positionOf(col, filter.lo, 0) * bw : 0, b = filter ? positionOf(col, filter.hi, 1) * bw : w;
  const at = (e) => { const r = svg.current.getBoundingClientRect(); return Math.min(w, Math.max(0, ((e.clientX - r.left) / r.width) * w)); };
  const set = (p, q) => {
    if (p > q) [p, q] = [q, p];
    const lo = valueAt(col, p / bw), hi = valueAt(col, q / bw);
    if (lo !== null && hi !== null && lo >= hi) return;
    const whole = (lo === null || (!col.bins.openLo && lo <= col.bins.from)) && (hi === null || (!col.bins.openHi && hi >= col.bins.to));
    onFilter(whole ? null : { lo, hi });
  };
  const down = (e) => {
    if (e.button) return;
    const x = at(e), g = e.pointerType === "touch" ? GRAB * 1.4 : GRAB / 2;
    svg.current.setPointerCapture(e.pointerId);
    const da = Math.abs(x - a), db = Math.abs(x - b);
    if (filter && Math.min(da, db) < g) drag.current = { fix: da < db ? b : a, x };
    else if (filter && x > a && x < b) drag.current = { move: x, a, b, x };
    else drag.current = { fix: x, x, fresh: true };
  };
  const move = (e) => {
    const x = at(e), d = drag.current;
    setHover(Math.min(n - 1, Math.floor(x / bw)));
    if (!d || (!d.on && Math.abs(x - d.x) < 4)) return;
    d.on = true;
    if (d.move === undefined) return set(d.fix, x);
    const by = Math.min(w - d.b, Math.max(-d.a, x - d.move)); set(d.a + by, d.b + by);
  };
  const up = () => {
    const d = drag.current; drag.current = null;
    if (!d || d.on) return;
    if (!d.fresh && d.move !== undefined) return onFilter(null);     // a tap inside the selection clears it
    if (d.fresh) { const i = Math.min(n - 1, Math.floor(d.x / bw)), [lo, hi] = barRange(col.bins, i); onFilter({ lo, hi }); }
  };
  const [lo, hi] = hover === null ? [] : barRange(col.bins, hover), clip = `clip${col.i}`;
  return html`<${Head} col=${col} filter=${filter} onFilter=${onFilter} note=${hover === null ? null : html`${showRange(col, lo, hi)}: <b>${count(now[hover])}</b>${active ? `, expected ${count(Math.round(all[hover] * share))}` : ""}`} />
    <svg ref=${svg} class="plot" viewBox=${`0 0 ${w} ${H + 18}`} width=${w} height=${H + 18} role="img" aria-label=${`Histogram of ${col.name}. ${filter ? "Filter: " + showRange(col, filter.lo, filter.hi) + "." : ""} The tallest bar has ${count(Math.max(...now.subarray(0, n)))} rows.`}
      onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { drag.current = null; setHover(null); }} onPointerLeave=${() => setHover(null)}>
      <clipPath id=${clip}><rect x=${a} y="0" width=${Math.max(0, b - a)} height=${H} /></clipPath>
      ${filter && html`<rect class="window" x=${a} y=${HEAD} width=${Math.max(0, b - a)} height=${H - HEAD} />`}
      <path class="bar off" d=${bars} />
      <path class="bar" d=${bars} clip-path=${`url(#${clip})`} />
      ${active && html`<path class="expected" d=${marks} />`}
      <path class="axis" d=${`M0 ${H + 0.5}H${w}`} />
      ${hover !== null && html`<rect class="hover" x=${hover * bw} y=${HEAD} width=${bw} height=${H - HEAD} />`}
      ${filter && [a, b].map((x) => html`<path class="edge" d=${`M${x} ${HEAD}V${H}`} /><rect class="grip" x=${Math.min(w - 5, Math.max(0, x - 2.5))} y=${(H + HEAD) / 2 - 12} width="5" height="24" rx="2.5" />`)}
      <text class="most" x="0" y="10">${short(Math.round(top))}</text>
      ${place(ticks(col, Math.max(2, Math.floor(w / 62))), bw, w).map((t) => html`<text class="tick" x=${t.x} y=${H + 14} text-anchor=${t.anchor}>${t.label}</text>`)}
    </svg>
    <${Foot} col=${col} now=${now} />`;
}

const SHOWN = 10;
export function Values({ col, now, all, filter, active, onFilter, find }) {
  const [more, setMore] = useState(false), k = col.top.length, rest = col.distinct > k;
  const cut = more || k <= SHOWN + 1 ? k : SHOWN, rows = col.top.slice(0, cut).map((label, i) => ({ label, bins: [i] }));
  if (cut < k || rest) rows.push({ label: `${count(col.distinct - cut)} others`, bins: Array.from({ length: k - cut + (rest ? 1 : 0) }, (_, i) => cut + i), others: true });
  const add = (a, r) => r.bins.reduce((s, b) => s + a[b], 0), nowSum = sum(now, k + 1), allSum = sum(all, k + 1), share = allSum ? nowSum / allSum : 0;
  const top = Math.max(1, ...rows.filter((r) => !r.others).map((r) => Math.max(add(now, r), active ? add(all, r) * share : 0)));
  const pick = (r) => {
    const s = new Set(filter?.bins ?? []), on = r.bins.every((b) => s.has(b));
    for (const b of r.bins) if (on) s.delete(b); else s.add(b);
    onFilter(s.size ? { bins: [...s].sort((a, b) => a - b) } : null);
  };
  return html`<${Head} col=${col} filter=${filter} onFilter=${onFilter} />
    <ul class="values">${rows.map((r) => { const v = add(now, r), on = !filter || (filter.bins ?? []).some((b) => r.bins.includes(b)); return html`<li key=${r.label}><button type="button" class=${on ? "value" : "value off"} aria-pressed=${!!filter && on} onClick=${() => pick(r)}>
      <span class="name">${r.label === "" ? "(blank)" : r.label}</span><span class="n">${count(v)}</span>
      ${!r.others && html`<span class="track"><i class="bar" style=${{ width: `${(v / top) * 100}%` }}></i>${active && html`<i class="expected" style=${{ left: `${((add(all, r) * share) / top) * 100}%` }}></i>`}</span>`}</button></li>`; })}</ul>
    ${k > SHOWN + 1 && html`<button type="button" class="link" onClick=${() => setMore(!more)}>${more ? "Show fewer" : `Show ${k} values`}</button>`}
    ${rest && !col.bool && html`<${Find} col=${col} find=${find} onFilter=${onFilter} />`}
    <${Foot} col=${col} now=${now} />`;
}

// Any value of a long list, the ones without a bar included.
function Find({ col, find, onFilter }) {
  const [q, setQ] = useState(""), [got, setGot] = useState(null), last = useRef(""), id = `find-${col.i}`;
  const search = async (text) => { setQ(text); const t = (last.current = text.trim()); if (!t) return setGot(null); const r = await find(t); if (last.current === t) setGot(r); return r; };
  const take = (v) => { last.current = ""; setQ(""); setGot(null); onFilter(v.code < col.top.length ? { bins: [v.code] } : { code: v.code, label: v.label }); };
  return html`<form class="find" onSubmit=${async (e) => { e.preventDefault(); const r = await search(q); if (r?.length) take(r[0]); }}>
    <label for=${id}>Find one of ${count(col.distinct)}</label><input id=${id} type="search" value=${q} autocomplete="off" autocapitalize="off" spellcheck=${false} onInput=${(e) => search(e.target.value)} />
    ${got && (got.length ? html`<ul>${got.map((v) => html`<li key=${v.code}><button type="button" onClick=${() => take(v)}>${v.label || "(blank)"}</button></li>`)}</ul>` : html`<p class="foot">No value contains “${q.trim()}”.</p>`)}</form>`;
}

export const filterText = (col, f) => (f.code !== undefined ? f.label : f.bins ? (() => { const named = f.bins.filter((b) => b < col.top.length).map((b) => col.top[b] || "(blank)"); const extra = f.bins.length - named.length; return named.length > 2 || !named.length ? `${named.length + extra} values` : named.join(", ") + (extra ? " and others" : ""); })() : showRange(col, f.lo, f.hi));

function Head({ col, filter, onFilter, note }) {
  return html`<header><h3 title=${`${col.name} (${col.sqlType})`}>${col.name}</h3>
    <p class="note">${note ?? (filter ? html`<b>${filterText(col, filter)}</b>` : "")}</p>
    ${filter && html`<button type="button" class="x" aria-label=${`Clear the filter on ${col.name}`} onClick=${() => onFilter(null)}>×</button>`}</header>`;
}
const Foot = ({ col, now }) => (col.missing || now[MISSING] ? html`<p class="foot">${count(now[MISSING])} with no value</p>` : null);

// Typed bounds, for exact values and for keyboards.
export function Exact({ col, filter, onFilter }) {
  const time = col.kind === "time", type = time ? (col.clock ? "time" : col.tick === 86400e6 ? "date" : "datetime-local") : "number";
  const text = (v) => (v === null || v === undefined ? "" : time ? new Date((v * col.tick) / 1000).toISOString().slice(type === "time" ? 11 : 0, type === "date" ? 10 : 19) : String(v));
  const shut = col.int ? 1 : 0;                            // whole numbers and days read as "to and including"
  const parse = (s, end) => (s === "" ? null : time ? (Date.parse(type === "date" ? s : (type === "time" ? "1970-01-01T" : "") + s + "Z") * 1000) / col.tick + (end && type === "date" ? 1 : 0) : Number(s) + (end ? shut : 0));
  const hi = filter?.hi === null || filter?.hi === undefined ? null : filter.hi - (time ? (type === "date" ? 1 : 0) : shut);
  const submit = (e) => {
    e.preventDefault();
    const d = new FormData(e.target), lo = parse(d.get("lo"), false), h = parse(d.get("hi"), true);
    onFilter(lo === null && h === null ? null : { lo, hi: h });
  };
  return html`<details class="exact"><summary>Type a range</summary><form onSubmit=${submit} key=${`${filter?.lo}|${filter?.hi}`}>
    <label>From <input name="lo" type=${type} step=${time ? "1" : "any"} defaultValue=${text(filter?.lo)} /></label>
    <label>${col.int && !(time && type !== "date") ? "To" : "Up to"} <input name="hi" type=${type} step=${time ? "1" : "any"} defaultValue=${text(hi)} /></label>
    <button>Apply</button></form></details>`;
}
