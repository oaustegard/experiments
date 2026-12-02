// Usage: node group_masks.js file.svg outdir ox oy vw vh W H
// Renders each top-level named <g> alone, filled solid white on black, cropped to the painting's
// frame (ox, oy, vw, vh in SVG units) at W x H pixels. Writes outdir/<i>.png, prints group ids as JSON.
const fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const [file, outdir, ox, oy, vw, vh, W, H] = process.argv.slice(2);
  const src = fs.readFileSync(file, 'utf8');
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +W, height: +H } });
  await p.setContent(`<body style="margin:0;background:#000">${src}</body>`);
  const ids = await p.evaluate(([ox, oy, vw, vh, W, H]) => {
    const s = document.querySelector('svg');
    s.setAttribute('viewBox', `${ox} ${oy} ${vw} ${vh}`); s.setAttribute('width', W); s.setAttribute('height', H);
    s.setAttribute('preserveAspectRatio', 'none');
    const st = document.createElement('style');
    st.textContent = 'svg > g * { fill: #fff !important; stroke: #fff !important; fill-opacity: 1 !important; stroke-opacity: 1 !important; opacity: 1 !important; filter: none !important }';
    document.head.appendChild(st);
    // Full-frame pattern "glazes" are texture passes, not objects: leave them out of the masks.
    const frame = vw * vh;
    s.querySelectorAll(':scope > g[id] *').forEach(e => {
      try { const b = e.getBBox(); if (b.width * b.height > 0.5 * frame) e.setAttribute('data-glaze', '1'); } catch {}
    });
    st.textContent += ' [data-glaze] { display: none !important }';
    return [...s.querySelectorAll(':scope > g[id]')].map(g => g.id);
  }, [ox, oy, vw, vh, W, H]);
  for (let i = 0; i < ids.length; i++) {
    await p.evaluate(i => { [...document.querySelectorAll('svg > g[id]')].forEach((g, j) => g.style.display = j === i ? '' : 'none'); }, i);
    await p.screenshot({ path: `${outdir}/${i}.png` });
  }
  console.log(JSON.stringify(ids));
  await b.close();
})();
