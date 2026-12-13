// Amp-style rotary knob for the loop count, 1 to 11. It drives the hidden <select id="loops">, which stays the
// source of truth: app.js reads its value, disables it while a model loads, and listens for its change event.
// Drag, scroll, arrow keys or a click on a number turn the knob; the change is committed when you let go
// (switching loops reloads the graph, so it should not fire on every tick of a drag).
const SVGNS = 'http://www.w3.org/2000/svg';
const MIN = 1, MAX = 11, TRAINED = 4;
const SWEEP = 300, START = -150;                       // degrees: 1 at -150, 11 at +150, 0 = straight up
const angleOf = (v) => START + (v - MIN) * SWEEP / (MAX - MIN);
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

export function mountKnob(select, host, readout) {
  const svg = el('svg', { viewBox: '0 0 200 200', class: 'knob', role: 'slider', tabindex: '0',
    'aria-label': 'Loops: how many times the core layers run per pass', 'aria-valuemin': MIN, 'aria-valuemax': MAX });
  const defs = el('defs', {}, svg);
  const g1 = el('radialGradient', { id: 'kb', cx: '40%', cy: '35%', r: '70%' }, defs);
  el('stop', { offset: '0', 'stop-color': '#4a4a4a' }, g1); el('stop', { offset: '1', 'stop-color': '#0b0b0b' }, g1);
  const g2 = el('radialGradient', { id: 'kc', cx: '45%', cy: '40%', r: '60%' }, defs);
  el('stop', { offset: '0', 'stop-color': '#f4e7b8' }, g2); el('stop', { offset: '1', 'stop-color': '#b9a46a' }, g2);

  // scale: trained zone and the untrained, louder zone
  el('path', { d: arc(78, angleOf(MIN), angleOf(TRAINED)), class: 'zone-trained' }, svg);
  el('path', { d: arc(78, angleOf(TRAINED), angleOf(MAX)), class: 'zone-loud' }, svg);
  const nums = [];
  for (let v = MIN; v <= MAX; v++) {
    const a = angleOf(v);
    const [x0, y0] = polar(70, a), [x1, y1] = polar(84, a);
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'tick' + (v === MAX ? ' eleven' : '') }, svg);
    const [tx, ty] = polar(95, a);
    const t = el('text', { x: tx, y: ty + 4, class: 'num' + (v === MAX ? ' eleven' : ''), 'data-v': v }, svg);
    t.textContent = String(v);
    nums.push(t);
  }
  // the knob: skirt, knurled cap, pointer; the group rotates
  const rot = el('g', { class: 'rot' }, svg);
  el('circle', { cx: 100, cy: 100, r: 62, class: 'skirt' }, rot);
  for (let i = 0; i < 48; i++) {
    const [x0, y0] = polar(56, i * 7.5), [x1, y1] = polar(62, i * 7.5);
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, class: 'knurl' }, rot);
  }
  el('circle', { cx: 100, cy: 100, r: 54, fill: 'url(#kb)', class: 'cap' }, rot);
  el('circle', { cx: 100, cy: 100, r: 30, fill: 'url(#kc)', class: 'insert' }, rot);
  el('line', { x1: 100, y1: 96, x2: 100, y2: 46, class: 'pointer' }, rot);
  host.appendChild(svg);

  const frame = host.closest('.amp') || host;               // the panel that carries the loud/eleven/busy styles
  let shown = Number(select.value), timer = null;
  const disabled = () => select.disabled;
  const show = (v) => {
    shown = v;
    rot.setAttribute('transform', `rotate(${angleOf(v)} 100 100)`);
    svg.setAttribute('aria-valuenow', v);
    svg.setAttribute('aria-valuetext', `${v} loop${v === 1 ? '' : 's'}${v > TRAINED ? ', untrained' : ''}`);
    nums.forEach((t) => t.classList.toggle('on', Number(t.dataset.v) === v));
    frame.classList.toggle('eleven', v === MAX);
    frame.classList.toggle('loud', v > TRAINED);
    if (readout) readout(v);
  };
  const commit = (v) => {
    clearTimeout(timer); timer = null;
    v = Math.min(MAX, Math.max(MIN, v));
    show(v);
    if (String(v) !== select.value) { select.value = String(v); select.dispatchEvent(new Event('change')); }
  };
  const later = (v) => { show(v); clearTimeout(timer); timer = setTimeout(() => commit(v), 450); };
  const fromPoint = (ev) => {
    const r = svg.getBoundingClientRect();
    const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
    let deg = Math.atan2(dx, -dy) * 180 / Math.PI;           // 0 = up, clockwise positive
    if (deg > 165) deg = 150; if (deg < -165) deg = -150;    // the dead zone at the bottom snaps to the nearest end
    return Math.round(MIN + (Math.min(150, Math.max(-150, deg)) - START) * (MAX - MIN) / SWEEP);
  };

  let dragging = false;
  svg.addEventListener('pointerdown', (ev) => {
    if (disabled()) return;
    const n = ev.target.dataset && ev.target.dataset.v;
    if (n) { commit(Number(n)); return; }                    // a click on a number jumps there
    dragging = true; svg.setPointerCapture(ev.pointerId); show(fromPoint(ev)); ev.preventDefault();
  });
  svg.addEventListener('pointermove', (ev) => { if (dragging) show(fromPoint(ev)); });
  const end = () => { if (dragging) { dragging = false; commit(shown); } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('wheel', (ev) => {
    if (disabled()) return;
    ev.preventDefault(); later(Math.min(MAX, Math.max(MIN, shown + (ev.deltaY < 0 ? 1 : -1))));
  }, { passive: false });
  svg.addEventListener('keydown', (ev) => {
    if (disabled()) return;
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 2, PageDown: -2 }[ev.key];
    if (step) { ev.preventDefault(); later(Math.min(MAX, Math.max(MIN, shown + step))); }
    else if (ev.key === 'Home') { ev.preventDefault(); commit(MIN); }
    else if (ev.key === 'End') { ev.preventDefault(); commit(MAX); }
    else if (ev.key === 'Enter') { ev.preventDefault(); commit(shown); }
  });

  // follow the select: app.js sets it from ?loops=, reverts it when a switch fails, and disables it while loading
  const sync = () => {
    frame.classList.toggle('busy', disabled());
    svg.setAttribute('aria-disabled', disabled() ? 'true' : 'false');
    if (!dragging && !timer && Number(select.value) !== shown) show(Number(select.value));
  };
  setInterval(sync, 200);
  show(shown); sync();
}
