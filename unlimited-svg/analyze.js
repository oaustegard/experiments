// Usage: node analyze.js file.svg outdir
// Prints element stats and renders the SVG truncated at 10/25/50/75/100% of its
// drawable elements (in emission order) into a contact sheet, to show paint order.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const [file, outdir] = process.argv.slice(2);
  const svg = fs.readFileSync(file, 'utf8');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 400 }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:#fff"><div id=h>${svg}</div></body>`);
  const stats = await page.evaluate(() => {
    const root = document.querySelector('#h svg');
    const all = [...root.querySelectorAll('*')];
    const tags = {};
    all.forEach(e => tags[e.tagName] = (tags[e.tagName] || 0) + 1);
    const draw = all.filter(e => ['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line', 'text'].includes(e.tagName)
      && !e.closest('defs, clipPath, mask, linearGradient, radialGradient, pattern'));
    const vb = root.viewBox.baseVal;
    const A = (vb && vb.width) ? vb.width * vb.height : 1;
    const areas = draw.map(e => { try { const b = e.getBBox(); return b.width * b.height / A; } catch { return 0; } });
    const q = n => { const k = Math.floor(areas.length * n / 4), s = areas.slice(k, Math.floor(areas.length * (n + 1) / 4)); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0; };
    return { viewBox: root.getAttribute('viewBox'), width: root.getAttribute('width'), height: root.getAttribute('height'),
      tags, drawable: draw.length, meanBBoxAreaByQuartile: [0, 1, 2, 3].map(q).map(x => +x.toFixed(4)),
      fills: new Set(draw.map(e => e.getAttribute('fill'))).size };
  });
  console.log(JSON.stringify(stats));
  // contact sheet of truncations
  const fracs = [0.1, 0.25, 0.5, 0.75, 1];
  await page.setContent(`<body style="margin:0;display:flex;gap:4px;background:#fff">${fracs.map(() => `<div style="width:276px">${svg}</div>`).join('')}</body>`);
  await page.evaluate(fracs => {
    document.querySelectorAll('body > div').forEach((d, i) => {
      const s = d.querySelector('svg'); s.setAttribute('width', 276); s.removeAttribute('height');
      const draw = [...s.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,text')]
        .filter(e => !e.closest('defs, clipPath, mask, linearGradient, radialGradient, pattern'));
      const keep = Math.ceil(draw.length * fracs[i]);
      draw.slice(keep).forEach(e => e.style.display = 'none');
    });
  }, fracs);
  const base = path.join(outdir, path.basename(file, '.svg'));
  await page.screenshot({ path: base + '_order.png', fullPage: true });
  await page.setContent(`<body style="margin:0;background:#fff"><div style="width:1024px">${svg}</div></body>`);
  await page.evaluate(() => { const s = document.querySelector('svg'); s.setAttribute('width', 1024); s.removeAttribute('height'); });
  await page.screenshot({ path: base + '_full.png', fullPage: true });
  await browser.close();
})();
