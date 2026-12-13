// Old-amp controls for the page: rotary knobs and bat-handle toggle switches. Each control drives a hidden form
// element that stays the source of truth: app.js reads #loops, #maxnew, #think, #mode and #th, disables #loops while
// a model loads, and listens for change events on #loops and #mode.
// A knob turns by drag, scroll, arrow keys or a click on a scale number. The change is committed when you let go,
// or 450 ms after the last scroll or key step: switching loops reloads the graph, so it must not fire on every tick.
const SVGNS = 'http://www.w3.org/2000/svg';
const SWEEP = 300, START = -150;                       // degrees: first value at -150, last at +150, 0 = straight up
let uid = 0;
const el = (tag, attrs, parent) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
};
const polar = (r, deg) => { const a = (deg - 90) * Math.PI / 180; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)]; };
const arc = (r, a0, a1) => {
  const [x0, y0] = polar(r, a0), [x1, y1] = polar(r, a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

// A generic knob over a list of values. opts: values, labels (values that get a number on the scale), label(v) for
// the scale text, zones [{from, to, cls}], tickClass(v), aria, ariaText(v), read() -> current value,
// write(v) commits, disabled() -> bool, onShow(v).
export function knob(host, o) {
  const vals = o.values, n = vals.length, id = ++uid;
  const angleAt = (i) => START + i * SWEEP / (n - 1);
  const idxOf = (v) => { let best = 0; vals.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(vals[best] - v)) best = i; }); return best; };
  const svg = el('svg', { viewBox: '-14 -6 228 212', class: 'knob', role: 'slider', tabindex: '0', 'aria-label': o.aria,
    'aria-valuemin': vals[0], 'aria-valuemax': vals[n - 1] });
  const defs = el('defs', {}, svg);
  const g1 = el('radialGradient', { id: `kb${id}`, cx: '40%', cy: '35%', r: '70%' }, defs);
  el('stop', { offset: '0', 'stop-color': '#4a4a4a' }, g1); el('stop', { offset: '1', 'stop-color': '#0b0b0b' }, g1);
  const g2 = el('radialGradient', { id: `kc${id}`, cx: '45%', cy: '40%', r: '60%' }, defs);
  el('stop', { offset: '0', 'stop-color': '#f4e7b8' }, g2); el('stop', { offset: '1', 'stop-color': '#b9a46a' }, g2);

  for (const z of o.zones || []) el('path', { d: arc(78, angleAt(idxOf(z.from)), angleAt(idxOf(z.to))), class: z.cls }, svg);
  const nums = [];
  vals.forEach((v, i) => {
    const a = angleAt(i), lab = (o.labels || vals).includes(v);
    const [x0, y0] = polar(lab ? 70 : 74, a), [x1, y1] = polar(84, a);
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'tick' + (o.tickClass ? o.tickClass(v) : '') }, svg);
    if (!lab) return;
    const [tx, ty] = polar(95, a);
    const t = el('text', { x: tx, y: ty + 4, class: 'num' + (o.tickClass ? o.tickClass(v) : ''), 'data-v': v }, svg);
    t.textContent = o.label ? o.label(v) : String(v);
    nums.push(t);
  });
  const rot = el('g', { class: 'rot' }, svg);
  el('circle', { cx: 100, cy: 100, r: 62, class: 'skirt' }, rot);
  for (let i = 0; i < 48; i++) {
    const [x0, y0] = polar(56, i * 7.5), [x1, y1] = polar(62, i * 7.5);
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'knurl' }, rot);
  }
  el('circle', { cx: 100, cy: 100, r: 54, fill: `url(#kb${id})`, class: 'cap' }, rot);
  el('circle', { cx: 100, cy: 100, r: 30, fill: `url(#kc${id})`, class: 'insert' }, rot);
  el('line', { x1: 100, y1: 96, x2: 100, y2: 46, class: 'pointer' }, rot);
  host.appendChild(svg);

  const disabled = o.disabled || (() => false);
  let shown = idxOf(o.read()), timer = null, dragging = false;
  const show = (i) => {
    shown = i; const v = vals[i];
    rot.setAttribute('transform', `rotate(${angleAt(i)} 100 100)`);
    svg.setAttribute('aria-valuenow', v);
    svg.setAttribute('aria-valuetext', o.ariaText ? o.ariaText(v) : String(v));
    nums.forEach((t) => t.classList.toggle('on', Number(t.dataset.v) === v));
    if (o.onShow) o.onShow(v);
  };
  const clampI = (i) => Math.min(n - 1, Math.max(0, i));
  const commit = (i) => { clearTimeout(timer); timer = null; i = clampI(i); show(i); if (vals[i] !== o.read()) o.write(vals[i]); };
  const later = (i) => { show(clampI(i)); clearTimeout(timer); timer = setTimeout(() => commit(shown), 450); };
  const fromPoint = (ev) => {
    const r = svg.getBoundingClientRect();
    const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
    let deg = Math.atan2(dx, -dy) * 180 / Math.PI;           // 0 = up, clockwise positive
    if (deg > 165) deg = 150; if (deg < -165) deg = -150;    // the dead zone at the bottom snaps to the nearest end
    return Math.round((Math.min(150, Math.max(-150, deg)) - START) * (n - 1) / SWEEP);
  };
  svg.addEventListener('pointerdown', (ev) => {
    if (disabled()) return;
    const v = ev.target.dataset && ev.target.dataset.v;
    if (v) { commit(idxOf(Number(v))); return; }             // a click on a scale number jumps there
    dragging = true; svg.setPointerCapture(ev.pointerId); show(fromPoint(ev)); ev.preventDefault();
  });
  svg.addEventListener('pointermove', (ev) => { if (dragging) show(fromPoint(ev)); });
  const end = () => { if (dragging) { dragging = false; commit(shown); } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('wheel', (ev) => { if (disabled()) return; ev.preventDefault(); later(shown + (ev.deltaY < 0 ? 1 : -1)); }, { passive: false });
  svg.addEventListener('keydown', (ev) => {
    if (disabled()) return;
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 2, PageDown: -2 }[ev.key];
    if (step) { ev.preventDefault(); later(shown + step); }
    else if (ev.key === 'Home') { ev.preventDefault(); commit(0); }
    else if (ev.key === 'End') { ev.preventDefault(); commit(n - 1); }
    else if (ev.key === 'Enter') { ev.preventDefault(); commit(shown); }
  });
  // follow the form element: app.js and the URL can set it, and app.js reverts a failed loop switch
  const sync = () => {
    svg.setAttribute('aria-disabled', disabled() ? 'true' : 'false');
    if (o.onSync) o.onSync(disabled());
    if (!dragging && !timer && idxOf(o.read()) !== shown) show(idxOf(o.read()));
  };
  setInterval(sync, 200);
  show(shown); sync();
  return svg;
}

// The loop-count knob, 1 to 11, on the hidden <select id="loops">. The .amp panel gets 'loud' above 4, 'eleven' at
// 11 and 'busy' while the select is disabled.
export function mountKnob(select, host, readout) {
  const MAX = 11, TRAINED = 4, frame = host.closest('.amp') || host;
  return knob(host, {
    values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    zones: [{ from: 1, to: TRAINED, cls: 'zone-trained' }, { from: TRAINED, to: MAX, cls: 'zone-loud' }],
    tickClass: (v) => (v === MAX ? ' eleven' : ''),
    aria: 'Loops: how many times the core layers run per pass',
    ariaText: (v) => `${v} loop${v === 1 ? '' : 's'}${v > TRAINED ? ', untrained' : ''}`,
    read: () => Number(select.value),
    write: (v) => { select.value = String(v); select.dispatchEvent(new Event('change')); },
    disabled: () => select.disabled,
    onSync: (d) => frame.classList.toggle('busy', d),
    onShow: (v) => { frame.classList.toggle('eleven', v === MAX); frame.classList.toggle('loud', v > TRAINED); if (readout) readout(v); },
  });
}

// A knob on a numeric <input>; fmt(v) formats the readout.
export function mountValueKnob(input, host, { values, labels, label, aria, readout, zones }) {
  return knob(host, {
    values, labels, label, aria, zones,
    read: () => Number(input.value),
    write: (v) => { input.value = String(v); input.dispatchEvent(new Event('change')); },
    onShow: (v) => readout && readout(v),
  });
}

// A chrome bat-handle toggle switch: lever up is `up.value`, down is `down.value`. get() reads the form element,
// set(v) writes it. Click, Space or Enter flips it.
export function mountToggle(host, { up, down, get, set, aria, onShow }) {
  const id = ++uid;
  const svg = el('svg', { viewBox: '0 0 90 120', class: 'toggle', role: 'switch', tabindex: '0', 'aria-label': aria });
  const defs = el('defs', {}, svg);
  const lg = el('linearGradient', { id: `tl${id}`, x1: '0', x2: '1', y1: '0', y2: '0' }, defs);
  [['0', '#6d6f73'], ['.35', '#ffffff'], ['.6', '#b9bcc2'], ['1', '#4b4d52']].forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, lg));
  const ng = el('linearGradient', { id: `tn${id}`, x1: '0', x2: '1', y1: '0', y2: '1' }, defs);
  [['0', '#f2f3f5'], ['.5', '#9a9da3'], ['1', '#e3e5e8']].forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, ng));
  const rg = el('radialGradient', { id: `tb${id}`, cx: '35%', cy: '30%', r: '70%' }, defs);
  el('stop', { offset: '0', 'stop-color': '#ffffff' }, rg); el('stop', { offset: '1', 'stop-color': '#8d9096' }, rg);
  const tUp = el('text', { x: 45, y: 13, class: 'tlab' }, svg); tUp.textContent = up.label;
  const tDn = el('text', { x: 45, y: 116, class: 'tlab' }, svg); tDn.textContent = down.label;
  // hex nut and bushing
  const hex = [...Array(6)].map((_, i) => { const a = (i * 60 + 30) * Math.PI / 180; return `${(45 + 21 * Math.cos(a)).toFixed(1)},${(60 + 21 * Math.sin(a)).toFixed(1)}`; }).join(' ');
  el('polygon', { points: hex, fill: `url(#tn${id})`, class: 'nut' }, svg);
  el('circle', { cx: 45, cy: 60, r: 12, fill: `url(#tb${id})`, class: 'bush' }, svg);
  // the lever: drawn pointing up, flipped about the bushing for down
  const lever = el('g', { class: 'lever' }, svg);
  el('path', { d: 'M40.5 60 L42 26 L48 26 L49.5 60 Z', fill: `url(#tl${id})`, class: 'bat' }, lever);
  el('ellipse', { cx: 45, cy: 25, rx: 5.5, ry: 6.5, fill: `url(#tl${id})`, class: 'bat' }, lever);
  el('circle', { cx: 45, cy: 60, r: 5, fill: '#2a2b2e' }, svg);
  host.appendChild(svg);

  const show = () => {
    const isUp = get() === up.value;
    lever.setAttribute('transform', isUp ? '' : 'rotate(180 45 60)');
    svg.setAttribute('aria-checked', isUp === (up.on !== false) ? 'true' : 'false');
    tUp.classList.toggle('on', isUp); tDn.classList.toggle('on', !isUp);
    if (onShow) onShow(get());
  };
  const flip = () => { set(get() === up.value ? down.value : up.value); show(); };
  svg.addEventListener('click', flip);
  svg.addEventListener('keydown', (ev) => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); flip(); } });
  setInterval(() => show(), 300);
  show();
  return svg;
}
