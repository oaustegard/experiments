// Usage: node fps.js animated.svg — rAF rate in 2 s windows during the build-up, at the page's native size.
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1024, height: 640 } });
  await p.setContent(`<body style="margin:0">${fs.readFileSync(process.argv[2], 'utf8')}</body>`);
  const r = await p.evaluate(() => new Promise(res => { const out = []; let n = 0, s = performance.now(), t0 = s;
    (function f(now) { n++; if (now - s >= 2000) { out.push(Math.round(n / ((now - s) / 1000))); n = 0; s = now; }
      now - t0 < 28000 ? requestAnimationFrame(f) : res(out); })(s); }));
  console.log(JSON.stringify(r)); await b.close();
})();
