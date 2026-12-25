// The two figures in the text. Orange-red is always what the simulated birds learned; blue is always real birds.
import { h, render } from 'preact'; import { useState, useRef, useEffect } from 'preact/hooks'; import htm from 'htm';
const html = htm.bind(h), one = v => v.toFixed(1), kg = m => m < 1 ? `${Math.round(m * 1000)} g` : `${m.toFixed(1)} kg`;

function Speeds({ rows }) {
  const [sort, setSort] = useState('mass'), max = 28.5, pct = v => `${100 * v / max}%`;
  const list = [...rows].sort((a, b) => sort === 'mass' ? a.mass - b.mass : (b.learned / b.measured) - (a.learned / a.measured));
  return html`<div class="opts" role="group" aria-label="Order of the birds"><button type="button" aria-pressed=${sort === 'mass'} onClick=${() => setSort('mass')}>Lightest first</button><button type="button" aria-pressed=${sort === 'err'} onClick=${() => setSort('err')}>Most overestimated first</button></div>
  <p class="legend"><span><i class="dot learned"></i>Learned in the simulator</span><span><i class="bar"></i>Measured by radar</span></p>
  <table class="speeds"><thead><tr><th scope="col">Bird</th><th scope="col" class="track"><span class="ticks" aria-hidden="true">${[0, 5, 10, 15, 20, 25].map(t => html`<b style=${{ left: pct(t) }}>${t}</b>`)}</span><span class="sr">Both speeds on a scale from 0 to 25 metres a second</span></th><th scope="col">Learned</th><th scope="col">Radar</th></tr></thead>
  <tbody>${list.map(r => html`<tr key=${r.latin} class=${r.latin.startsWith('Corvus corax') ? 'raven' : ''}><th scope="row">${r.name}<small>${kg(r.mass)}</small></th>
    <td class="track" aria-hidden="true"><span class="lane">${[0, 5, 10, 15, 20, 25].map(t => html`<u style=${{ left: pct(t) }}></u>`)}<s style=${{ left: pct(Math.min(r.learned, r.measured)), width: pct(Math.abs(r.learned - r.measured)) }}></s><i class="dot learned" style=${{ left: pct(r.learned) }}></i><i class="bar" style=${{ left: pct(r.measured) }}></i></span></td><td>${one(r.learned)}</td><td>${one(r.measured)}</td></tr>`)}</tbody></table>`;
}

function Beats({ d }) {
  const box = useRef(), [w, setW] = useState(640), [tip, setTip] = useState(null); useEffect(() => { const o = new ResizeObserver(([e]) => setW(e.contentRect.width)); o.observe(box.current); return () => o.disconnect(); }, []);
  const H = 290, m = { l: 48, r: 12, t: 30, b: 46 }, X0 = Math.log(1.35), X1 = Math.log(16.5), top = 40, x = f => m.l + (Math.log(f) - X0) / (X1 - X0) * (w - m.l - m.r), y = c => H - m.b - c / top * (H - m.t - m.b), say = v => v < .05 ? 'the cheapest flight found' : `${v.toFixed(0)}% above the cheapest`;
  const pts = [...d.fixed.map(p => ({ ...p, who: 'Wingbeat fixed' })), ...d.free.map((p, i) => ({ ...p, who: `Brood ${i + 1}` }))];
  const near = e => { const r = e.currentTarget.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; let best = null, q = 50; for (const p of pts) { const v = Math.hypot(x(p.f) - px, y(p.over) - py); if (v < q) { q = v; best = p; } } setTip(best); };
  return html`<p class="legend"><span><i class="stroke learned"></i>Cheapest flight with the wingbeat fixed</span><span><i class="ring learned"></i>Six broods free to choose</span><span><i class="bar"></i>Formula from real birds</span></p>
  <div class="plot" ref=${box}><svg width=${w} height=${H} viewBox=${`0 0 ${w} ${H}`} role="img" aria-label=${`Energy per metre against wingbeat for the simulated raven. Between about 3 and 8 beats a second the cost changes by only a few percent.`} onPointerMove=${near} onPointerDown=${near} onPointerLeave=${e => e.pointerType === 'mouse' && setTip(null)}>
    ${[0, 10, 20, 30, 40].map(c => html`<g key=${c}><line class="grid" x1=${m.l} x2=${w - m.r} y1=${y(c)} y2=${y(c)} /><text class="tick" x=${m.l - 8} y=${y(c) + 4} text-anchor="end">${c ? `+${c}%` : 'least'}</text></g>`)}
    ${[1.5, 2, 3, 4, 6, 8, 11, 15].map(f => html`<text key=${f} class="tick" x=${x(f)} y=${H - m.b + 20} text-anchor="middle">${f}</text>`)}<text class="tick" x=${(m.l + w - m.r) / 2} y=${H - 5} text-anchor="middle">Wingbeats a second</text><text class="tick" x="0" y="12">Energy per metre</text>
    <path class="curve" d=${'M' + d.fixed.map(p => `${x(p.f).toFixed(1)},${y(p.over).toFixed(1)}`).join('L')} />
    <line class="reallead" x1=${x(d.real)} x2=${x(d.real)} y1=${y(0)} y2=${y(17)} /><text class="name" x=${x(d.real)} y=${y(17) - 7} text-anchor="middle">${one(d.real)} by the formula</text>${d.free.map((p, i) => html`<circle key=${i} class="free" cx=${x(p.f)} cy=${y(p.over)} r="4.5" />`)}
    ${tip && html`<circle class="pick" cx=${x(tip.f)} cy=${y(tip.over)} r="8" />`}</svg>
    <p class="tip" role="status">${tip ? `${tip.who}: ${one(tip.f)} beats a second, ${say(tip.over)}, ${one(tip.speed)} m/s` : 'Point at a mark, or tap it, for its numbers.'}</p></div>`;
}

const d = await fetch('data.json').then(r => r.json());
render(html`<${Speeds} rows=${d.speeds} />`, document.getElementById('fig-speeds')); render(html`<${Beats} d=${d.beats} />`, document.getElementById('fig-beats'));
