const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 512, height: 320 } });
  await p.setContent(`<body style="margin:0">${fs.readFileSync(process.argv[2], 'utf8').replace('width="1024"', 'width="512"').replace('height="640"', 'height="320"')}</body>`);
  let t0 = Date.now();
  for (const t of [4, 10, 18, 29]) { await p.waitForTimeout(t * 1000 - (Date.now() - t0)); await p.screenshot({ path: `out/frame_${t}.png` }); }
  await b.close(); // fps is measured during the build-up by fps.js
})();
