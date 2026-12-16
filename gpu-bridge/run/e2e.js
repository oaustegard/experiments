const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync, spawn } = require('child_process');
// End-to-end check: gpu_bridge.py (session side) -> mockgh.js (GitHub REST over a local bare repo) -> the page on SwiftShader.
// Run from a scratch directory: node /path/to/gpu-bridge/run/e2e.js. CLI defaults to the claude-workspace checkout.
const S = process.cwd(), WEB = path.join(__dirname, '..', 'web'), CLI = process.env.GPU_BRIDGE_CLI || '/home/user/claude-workspace/scripts/gpu_bridge.py';
const MOCK = path.join(__dirname, 'mockgh.js');
const sh = (cmd, args, env) => execFileSync(cmd, args, { encoding: 'utf8', env: { ...process.env, ...env } });
(async () => {
  // bare repo seeded with a README
  fs.rmSync('bare.git', { recursive: true, force: true }); fs.rmSync('seed', { recursive: true, force: true }); fs.rmSync('clone', { recursive: true, force: true });
  sh('git', ['init', '-q', '--bare', '-b', 'main', 'bare.git']); sh('git', ['clone', '-q', 'bare.git', 'seed']);
  fs.writeFileSync('seed/README.md', 'comms\n');
  // a job from an old day, still queued (for a tab that isn't open): its day PR (#21) must stay open; #20's day is drained
  fs.mkdirSync('seed/jobs/pend-old', { recursive: true }); fs.writeFileSync('seed/jobs/pend-old/job.js', 'return 1;');
  fs.writeFileSync('seed/jobs/pend-old/job.json', JSON.stringify({ id: 'pend-old', created: Date.UTC(2020, 0, 2), target: 'nosuchtab', wake: { partition: '2020-01-02', pr: 21 }, inputs: {} }));
  sh('git', ['-C', 'seed', 'add', '.']); sh('git', ['-C', 'seed', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init']); sh('git', ['-C', 'seed', 'push', '-q', 'origin', 'HEAD:main']);
  const MOCK_PRS = [{ number: 20, state: 'open', head: { ref: 'wake-2020-01-01' } }, { number: 21, state: 'open', head: { ref: 'wake-2020-01-02' } }];
  const api = spawn('node', [MOCK, path.join(S, 'bare.git'), process.env.MOCK_LATENCY_MS || '250'], { stdio: 'inherit', env: { ...process.env, MOCK_PRS: JSON.stringify(MOCK_PRS) } });
  const hits = {};   // /flaky/<name>/<n>: answers 403 to the first n requests per name, like jsDelivr right after a push
  const web = http.createServer((q, r) => { const fl = /^\/flaky\/([\w-]+)\/(\d+)/.exec(q.url); if (fl) { hits[fl[1]] = (hits[fl[1]] || 0) + 1; r.writeHead(hits[fl[1]] <= +fl[2] ? 403 : 200, { 'access-control-allow-origin': '*' }); return r.end('ok'); } const f = path.join(WEB, new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html')); let buf; try { buf = fs.readFileSync(f); } catch { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(buf); }).listen(8765);
  const env = { GPU_BRIDGE_REMOTE: path.join(S, 'bare.git'), GPU_BRIDGE_REPO: path.join(S, 'clone'), GPU_BRIDGE_API: 'http://localhost:8766' };
  // session side: submit a real WGSL job with an .npy input
  sh('python3', ['-c', 'import numpy as np; np.save("a.npy", np.arange(1,1025,dtype=np.float32))']);
  fs.writeFileSync('job.js', `const { a } = ctx.inputs;
const wgsl = \`@group(0) @binding(0) var<storage, read_write> a: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) { if (g.x < arrayLength(&a)) { a[g.x] = a[g.x] * a[g.x]; } }\`;
const r = await ctx.compute({ wgsl, bindings: [a], dispatch: [Math.ceil(a.length / 64)], read: [0] });
ctx.log("n", a.length);
return { sq: r.out[0], ms: r.medianMs, meta: { k: ctx.inputs.k } };`);
  // page side
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader'] });
  const ctx0 = await b.newContext({ viewport: { width: 390, height: 1000 } }); const p = await ctx0.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://localhost:8765/?api=http://localhost:8766&retryWaits=1500,1500'); await p.waitForTimeout(2000);
  await p.fill('#token', 'test-token'); await p.click('#connect');
  // a second tab on the same repo: each job must still run exactly once
  const p2 = await b.newPage(); p2.on('pageerror', (e) => errs.push('tab2: ' + e.message));
  await p2.goto('http://localhost:8765/?api=http://localhost:8766&retryWaits=1500,1500'); await p2.waitForTimeout(1500);
  await p2.fill('#token', 'test-token'); await p2.click('#connect');
  await p.evaluate(() => { const f = document.querySelector('#connForm'); f.requestSubmit(); f.requestSubmit(); });   // two connects 4 ms apart in one tab, as on the phone 2026-10-25
  await p.waitForTimeout(1500);   // both tabs listening before any job exists
  const sub1 = sh('python3', [CLI, 'submit', 'job.js', '--id', 'sq-1', '--note', 'square 1024', '--input', 'a=a.npy', '--input', 'k=@{"n":3}'], env).trim();
  console.log('submit:', sub1);
  const todayPR = JSON.parse(sub1).wakePR;
  // a job from a session that predates wake partitions (no `wake` field): it must wake the legacy PR #1
  fs.mkdirSync('clone/jobs/legacy-1', { recursive: true }); fs.writeFileSync('clone/jobs/legacy-1/job.js', 'return { ok: 1 };');
  fs.writeFileSync('clone/jobs/legacy-1/job.json', JSON.stringify({ id: 'legacy-1', created: Date.now(), note: 'legacy', timeoutMs: 60000, inputs: {} }));
  sh('git', ['-C', 'clone', 'add', 'jobs/legacy-1']); sh('git', ['-C', 'clone', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'job legacy-1 (old CLI)']);
  sh('git', ['-C', 'clone', 'pull', '-q', '--rebase', 'origin', 'main']); sh('git', ['-C', 'clone', 'push', '-q', 'origin', 'HEAD:main']);
  fs.writeFileSync('bad.js', 'throw new Error("boom")');
  sh('python3', [CLI, 'submit', 'bad.js', '--id', 'bad-1'], env);
  for (const k of [2, 3, 4]) sh('python3', [CLI, 'submit', 'job.js', '--id', `sq-${k}`, '--input', 'a=a.npy', '--input', 'k=@{"n":3}'], env);   // enough jobs that each tab gets several
  // a job that reports progress: some tab must show it on the job's bar while it runs
  fs.writeFileSync('prog.js', 'for (let i = 1; i <= 8; i++) { ctx.progress(i / 8, `step ${i} of 8`); await new Promise((r) => setTimeout(r, 500)); } return { ok: 1 };');
  sh('python3', [CLI, 'submit', 'prog.js', '--id', 'prog-1'], env);
  // transient failures: ctx.fetchBytes retries a 403 inside the job; a raw fetch that 403s once reruns the job;
  // a job that throws its own error, or keeps getting 403 past the retries, is not masked
  fs.writeFileSync('flaky.js', 'const b = await ctx.fetchBytes("http://localhost:8765/flaky/fb/2"); return { n: b.length };');
  sh('python3', [CLI, 'submit', 'flaky.js', '--id', 'flaky-fb'], env);
  fs.writeFileSync('flaky2.js', 'const r = await fetch("http://localhost:8765/flaky/raw/1"); if (!r.ok) throw new Error("x: HTTP " + r.status); return { ok: 1 };');
  sh('python3', [CLI, 'submit', 'flaky2.js', '--id', 'flaky-job'], env);
  fs.writeFileSync('flaky3.js', 'const r = await fetch("http://localhost:8765/flaky/dead/99"); if (!r.ok) throw new Error("x: HTTP " + r.status); return { ok: 1 };');
  sh('python3', [CLI, 'submit', 'flaky3.js', '--id', 'flaky-dead'], env);
  let progSeen = null;
  for (const t1 = Date.now(); !progSeen && Date.now() - t1 < 60000; await new Promise((r) => setTimeout(r, 200))) {
    for (const pg of [p, p2]) {
      const txt = await pg.$$eval('[data-prog] span', (e) => e.map((x) => x.textContent)).catch(() => []);
      progSeen = progSeen || txt.find((x) => /step \d of 8 · \d+% · /.test(x)) || null;
    }
  }
  console.log('progress bar (want a step label):', progSeen);
  const t0 = Date.now(); let st;
  while (Date.now() - t0 < 120000) { try { st = sh('python3', [CLI, 'status', 'bad-1'], env); } catch (e) { st = e.stdout; if (e.status === 1 && ['sq-2', 'sq-3', 'sq-4'].every((j) => { try { sh('python3', [CLI, 'status', j], env); return true; } catch { return false; } })) break; } await new Promise((r) => setTimeout(r, 1500)); }
  for (const t1 = Date.now(); Date.now() - t1 < 60000; await new Promise((r) => setTimeout(r, 1000))) { try { sh('python3', [CLI, 'status', 'flaky-dead'], env); } catch (e) { if (e.status === 1) break; } }
  const res = (id) => { try { return JSON.parse(sh('python3', [CLI, 'fetch', id, '--out', path.join(S, 'out-' + id)], env)); } catch (e) { return JSON.parse(e.stdout); } };
  for (const id of ['flaky-fb', 'flaky-job', 'flaky-dead', 'bad-1']) { const r = res(id); console.log(`${id}: ${r.status} attempts=${(r.attempts || []).length} logs=${JSON.stringify(r.logs)} error=${JSON.stringify((r.error || '').split('\n')[0])}`); }
  console.log('want: flaky-fb done 0 attempts with 2 retry logs; flaky-job done 1 attempt; flaky-dead error 2 attempts; bad-1 error 0 attempts, message "Error: boom"');
  // an open panel survives polls, and its Copy button copies the error
  const pg = (await p.$('details[data-key="bad-1"]')) ? p : p2;
  await pg.evaluate(() => { document.querySelector('details[data-key="bad-1"]').open = true; });
  await pg.waitForTimeout(12000);
  console.log('bad-1 panel still open after 12 s of polls (want true):', await pg.evaluate(() => document.querySelector('details[data-key="bad-1"]')?.open));
  await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await pg.click('details[data-key="bad-1"] [data-copy]');
  console.log('copied:', JSON.stringify(await pg.evaluate(() => navigator.clipboard.readText())));
  // targeting: name the two tabs, send a job to each by name, and one to a tab that isn't open
  const fails = [];
  const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
  for (const [pg_, name] of [[p, 'alpha'], [p2, 'beta']]) { await pg_.fill('#tabName', name); await pg_.click('#saveName'); }
  const tabIds = { alpha: (await p.textContent('#dev')).match(/· id ([a-z0-9]{8})/)[1], beta: (await p2.textContent('#dev')).match(/· id ([a-z0-9]{8})/)[1] };
  console.log('tab ids:', JSON.stringify(tabIds));
  await p.waitForTimeout(6000);   // both renames committed and rescanned
  fs.writeFileSync('who.js', 'await new Promise((r) => setTimeout(r, 1500)); return { ok: 1 };');
  // submit order alternates so that, untargeted, each tab would take some of the other's jobs
  for (const [id, t] of [['tgt-b1', 'beta'], ['tgt-a1', 'alpha'], ['tgt-b2', 'BETA'], ['tgt-a2', tabIds.alpha], ['tgt-none', 'nosuchtab']]) sh('python3', [CLI, 'submit', 'who.js', '--id', id, '--target', t], env);
  // a result commit that fails: the page must commit an error result instead, and claim once
  fs.writeFileSync('rej.js', 'return { x: "mock-reject-blob" };');
  sh('python3', [CLI, 'submit', 'rej.js', '--id', 'fail-commit', '--target', 'alpha'], env);
  // a job whose error result can't be committed either: the page must release its claim, once, and not take it again
  sh('python3', [CLI, 'submit', 'who.js', '--id', 'mock-reject-blob-1', '--target', 'beta'], env);
  const subj = () => sh('git', ['--git-dir', 'bare.git', 'log', '--format=%s', 'main']).trim().split('\n');
  for (const t1 = Date.now(); Date.now() - t1 < 120000; await new Promise((r) => setTimeout(r, 1500))) {
    const ss = subj();
    if (['tgt-a1', 'tgt-a2', 'tgt-b1', 'tgt-b2'].every((j) => ss.includes(`gpu-bridge: ${j} done`)) && ss.includes('gpu-bridge: fail-commit error') && ss.includes('gpu-bridge: release mock-reject-blob-1')) break;
  }
  await p.waitForTimeout(20000);   // several more polls: no tab may take the released job back, or the untargeted-elsewhere one
  const ss = subj(), count = (x) => ss.filter((y) => y === x).length;
  for (const [j, want] of [['tgt-a1', 'alpha'], ['tgt-a2', 'alpha'], ['tgt-b1', 'beta'], ['tgt-b2', 'beta']]) {
    const r = res(j);
    check(r.status === 'done' && r.tabName === want && r.tab === tabIds[want] && count(`gpu-bridge: claim ${j}`) === 1, `${j} ran once, in ${want} (got ${r.status} in ${r.tabName}/${r.tab}, ${count(`gpu-bridge: claim ${j}`)} claims)`);
  }
  check(count('gpu-bridge: claim tgt-none') === 0, 'tgt-none (target nosuchtab) was never claimed');
  let noneSt; try { sh('python3', [CLI, 'status', 'tgt-none'], env); noneSt = 'exit 0'; } catch (e) { noneSt = 'exit ' + e.status; }
  check(noneSt === 'exit 3', `tgt-none still pending (${noneSt})`);
  const p2txt = await p2.$$eval('.job', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim()).filter((t) => t.startsWith('tgt-none')));
  check(p2txt.some((t) => /queued.*for nosuchtab, not this tab \(beta\)/.test(t)), `beta's row for tgt-none says it is for another tab: ${JSON.stringify(p2txt)}`);
  const ptxt = await p.$$eval('.job', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim()).filter((t) => /^tgt-b/.test(t)));
  check(ptxt.length > 0 && ptxt.every((t) => !/taken/.test(t)), `alpha never showed beta's jobs as taken: ${JSON.stringify(ptxt)}`);
  const fc = res('fail-commit');
  check(fc.status === 'error' && /^Could not commit the result: .*blob rejected/.test(fc.error || '') && count('gpu-bridge: claim fail-commit') === 1 && fc.tabName === 'alpha', `fail-commit: error result committed in place of the rejected one, 1 claim (${fc.status}, ${count('gpu-bridge: claim fail-commit')} claims, ${JSON.stringify((fc.error || '').slice(0, 90))})`);
  const head = sh('git', ['--git-dir', 'bare.git', 'ls-tree', '-r', '--name-only', 'main']).split('\n');
  check(count('gpu-bridge: claim mock-reject-blob-1') === 1 && count('gpu-bridge: release mock-reject-blob-1') === 1 && !head.includes('results/mock-reject-blob-1/claim.json') && !head.includes('results/mock-reject-blob-1/result.json'),
    `mock-reject-blob-1: claimed once, claim released, no result (${count('gpu-bridge: claim mock-reject-blob-1')} claims, ${count('gpu-bridge: release mock-reject-blob-1')} releases)`);
  const relTxt = await p2.$$eval('.job', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ').trim()).filter((t) => t.startsWith('mock-reject-blob-1')));
  console.log('beta row for the released job:', JSON.stringify(relTxt));
  const br = JSON.parse(sh('python3', [CLI, 'bridge'], env));
  check(['alpha', 'beta'].every((n) => br.tabs.some((t) => t.name === n && t.tab === tabIds[n] && t.device && t.lastSeenAgoMin < 5)), `bridge lists both tabs by name: ${JSON.stringify(br.tabs.map((t) => [t.name, t.device, t.tab, t.lastSeenAgoMin]))}`);
  const w = require('child_process').spawnSync('python3', [CLI, 'submit', 'who.js', '--id', 'tgt-warn2', '--target', 'gamma'], { encoding: 'utf8', env: { ...process.env, ...env } }); const warn = w.stderr;
  check(/no tab matching 'gamma'/.test(warn), `submit --target warns about a tab that isn't open: ${JSON.stringify(warn.trim())}`);
  console.log(`targeting and failure handling: ${fails.length ? 'FAIL (' + fails.length + ')' : 'PASS'}`);
  // a tab that dies mid-job (iOS reloads a tab that ran out of memory): the reloaded page commits an error
  // result instead of leaving the job "taken"; a live tab of the same browser keeps its running job
  const p4 = await p.context().newPage(); p4.on('pageerror', (e) => errs.push('tab4: ' + e.message));
  await p4.goto('http://localhost:8765/?api=http://localhost:8766&name=gamma'); await p4.waitForTimeout(1500);
  await p4.fill('#token', 'test-token'); await p4.click('#connect'); await p4.waitForTimeout(4000);
  fs.writeFileSync('hang.js', 'await new Promise((r) => setTimeout(r, 25000)); return { ok: 1 };');
  sh('python3', [CLI, 'submit', 'hang.js', '--id', 'crash-a', '--target', 'alpha', '--timeout', '60000'], env);
  sh('python3', [CLI, 'submit', 'hang.js', '--id', 'live-g', '--target', 'gamma', '--timeout', '60000'], env);
  for (const t1 = Date.now(); Date.now() - t1 < 60000; await new Promise((r) => setTimeout(r, 1000))) {
    const ss2 = subj(); if (ss2.includes('gpu-bridge: claim crash-a') && ss2.includes('gpu-bridge: claim live-g')) break;
  }
  await p.reload(); await p.waitForTimeout(1500);   // alpha "crashes": same browser, new page, new tab id
  await p.fill('#token', 'test-token'); await p.click('#connect');
  for (const t1 = Date.now(); Date.now() - t1 < 60000; await new Promise((r) => setTimeout(r, 1000))) { if (subj().includes('gpu-bridge: crash-a error')) break; }
  const ca = res('crash-a');
  check(ca.status === 'error' && /reloaded while this job was running/.test(ca.error || '') && ca.recoveredBy && ca.recoveredBy !== tabIds.alpha,
    `crash-a: error result from the reloaded page (${ca.status}, ${JSON.stringify((ca.error || '').slice(0, 70))}, recoveredBy ${ca.recoveredBy})`);
  for (const t1 = Date.now(); Date.now() - t1 < 60000; await new Promise((r) => setTimeout(r, 1000))) { if (subj().some((x) => /^gpu-bridge: live-g (done|error)$/.test(x))) break; }
  const lg = res('live-g'), ss3 = subj();
  check(lg.status === 'done' && lg.tabName === 'gamma', `live-g: the live gamma tab finished its job, untouched by alpha's recovery (${lg.status} in ${lg.tabName})`);
  check(ss3.filter((x) => x === 'gpu-bridge: claim crash-a').length === 1 && ss3.filter((x) => x === 'gpu-bridge: crash-a error').length === 1, 'crash-a: claimed once, one error result, not rerun');
  const wk = await (await fetch('http://localhost:8766/__comments')).json();
  check(JSON.stringify(wk).includes('crash-a') && JSON.stringify(wk).includes('page reloaded mid-run'), 'crash-a: a wake comment says the page reloaded mid-run');
  console.log(`crash recovery: ${fails.length ? 'FAIL (' + fails.length + ' total)' : 'PASS'}`);
  // ---- wake partitions: one PR per UTC day a job was submitted, the legacy PR for jobs without `wake`
  const prsNow = async () => (await fetch('http://localhost:8766/__prs')).json();
  const wakes = async () => (await fetch('http://localhost:8766/__wakes')).json();
  const today = new Date().toISOString().slice(0, 10);
  let prl = await prsNow();
  check(todayPR && prl.some((x) => x.number === todayPR && x.head.ref === 'wake-' + today), `submit printed wakePR #${todayPR}, the PR from wake-${today}`);
  check(JSON.parse(sh('python3', [CLI, 'wake'], env)).pr === todayPR, 'gpu_bridge.py wake prints the same PR for today');
  let wk2 = await wakes();
  check(wk2.some((w) => w.pr === 1 && w.body.includes('`legacy-1` done')), 'legacy-1 (no wake field) woke the legacy PR #1');
  check(wk2.filter((w) => /`(sq-\d|bad-1|tgt-\w+)`/.test(w.body)).every((w) => w.pr === todayPR) && wk2.some((w) => w.pr === todayPR && w.body.includes('`sq-1` done')),
    `new jobs woke only today's PR #${todayPR}: ${JSON.stringify(wk2.filter((w) => w.pr !== todayPR).map((w) => w.pr + ' ' + w.body.slice(0, 40)))}`);
  check(prl.find((x) => x.number === 20).state === 'closed' && prl.find((x) => x.number === 21).state === 'open',
    `housekeeping closed drained day PR #20 and kept #21, whose job pend-old is still queued (${JSON.stringify(prl.map((x) => [x.number, x.head.ref, x.state]))})`);
  // a job whose job.json names a day but no PR: the page opens that day's PR itself (branch + WAKE.md + PR)
  sh('git', ['-C', 'clone', 'pull', '-q', 'origin', 'main']);
  fs.mkdirSync('clone/jobs/part-only', { recursive: true }); fs.writeFileSync('clone/jobs/part-only/job.js', 'return { ok: 1 };');
  fs.writeFileSync('clone/jobs/part-only/job.json', JSON.stringify({ id: 'part-only', created: Date.UTC(2026, 0, 5), target: 'beta', wake: { partition: '2026-01-05' }, inputs: {} }));
  sh('git', ['-C', 'clone', 'add', 'jobs/part-only']); sh('git', ['-C', 'clone', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'job part-only']); sh('git', ['-C', 'clone', 'push', '-q', 'origin', 'HEAD:main']);
  for (const t1 = Date.now(); Date.now() - t1 < 60000; await new Promise((r) => setTimeout(r, 1000))) { if ((await wakes()).some((w) => w.body.includes('`part-only`'))) break; }
  prl = await prsNow(); const pr05 = prl.find((x) => x.head.ref === 'wake-2026-01-05');
  const wake05 = sh('git', ['--git-dir', 'bare.git', 'ls-tree', '--name-only', 'wake-2026-01-05']);
  check(pr05 && (await wakes()).some((w) => w.pr === pr05.number && w.body.includes('`part-only` done')) && wake05.includes('WAKE.md') && wake05.includes('README.md'),
    `part-only: the page opened wake-2026-01-05 (#${pr05?.number}, main's tree + WAKE.md) and commented there`);
  console.log(`wake partitions: ${fails.length ? 'FAIL (' + fails.length + ' total)' : 'PASS'}`);

  // ---- cancel
  const twice = async (pg_, id) => { await pg_.click(`[data-cancel="${id}"]`); await pg_.waitForTimeout(300); await pg_.click(`[data-cancel="${id}"]`); };
  const waitSubj = async (x, ms = 60000) => { for (const t1 = Date.now(); Date.now() - t1 < ms; await new Promise((r) => setTimeout(r, 500))) if (subj().includes(x)) return true; return false; };
  const stx = (id) => { try { sh('python3', [CLI, 'status', id], env); return 0; } catch (e) { return e.status; } };
  await p2.waitForTimeout(3000);
  // 1. a queued job (for a tab that isn't open), from beta's row: cancelled outright, never claimed
  const rowTxt = async (pg_, id) => (await pg_.$$eval('.job', (e, id) => e.filter((x) => x.querySelector('.id')?.textContent === id).map((x) => x.textContent.replace(/\s+/g, ' ').trim()), id))[0] || '';
  const cnt = (x) => subj().filter((y) => y === x).length;   // fresh, unlike count(), which reads an earlier log
  check(/Cancel/.test(await rowTxt(p2, 'tgt-none')), `beta shows a Cancel button on queued tgt-none: ${JSON.stringify(await rowTxt(p2, 'tgt-none'))}`);
  await p2.click('[data-cancel="tgt-none"]');
  check(/Confirm cancel/.test(await rowTxt(p2, 'tgt-none')) && !subj().includes('gpu-bridge: tgt-none cancelled'), 'first tap only arms the button');
  await p2.click('[data-cancel="tgt-none"]');
  const okQ = await waitSubj('gpu-bridge: tgt-none cancelled', 30000), rq = res('tgt-none');
  check(okQ && rq.status === 'cancelled' && rq.cancelledWhile === 'queued' && rq.cancelledBy?.tab === tabIds.beta && cnt('gpu-bridge: claim tgt-none') === 0 && stx('tgt-none') === 4,
    `tgt-none cancelled from beta's page while queued, never claimed, status exit 4 (${rq.status}, ${JSON.stringify(rq.cancelledBy)})`);
  // 2. the job beta itself is running: the worker is stopped at once and the result says who cancelled
  sh('python3', [CLI, 'submit', 'hang.js', '--id', 'cx-run', '--target', 'beta', '--timeout', '60000'], env);
  await waitSubj('gpu-bridge: claim cx-run'); await p2.waitForTimeout(2500);
  const tClick = Date.now(); await twice(p2, 'cx-run');
  const okR = await waitSubj('gpu-bridge: cx-run cancelled', 20000), rr = res('cx-run');
  check(okR && Date.now() - tClick < 15000 && rr.status === 'cancelled' && rr.cancelledWhile === 'running' && rr.cancelledBy?.tab === tabIds.beta && /Cancelled by tab/.test(rr.error || ''),
    `cx-run (25 s job) cancelled in beta ${((Date.now() - tClick) / 1000).toFixed(1)} s after the tap: ${JSON.stringify((rr.error || '').slice(0, 90))}`);
  check((await wakes()).some((w) => w.pr === todayPR && /`cx-run` cancelled by tab/.test(w.body)), 'cx-run: the wake comment says who cancelled it');
  sh('python3', [CLI, 'submit', 'job.js', '--id', 'sq-after', '--target', 'beta', '--input', 'a=a.npy', '--input', 'k=@{"n":3}'], env);
  await waitSubj('gpu-bridge: sq-after done', 60000);
  check(res('sq-after').status === 'done', 'beta runs the next job after a cancel (worker restarted)');
  // 3. from a session, while beta runs it: cancel.json only; beta stops it at its next poll
  sh('python3', [CLI, 'submit', 'hang.js', '--id', 'cx-cli', '--target', 'beta', '--timeout', '60000'], env);
  await waitSubj('gpu-bridge: claim cx-cli'); await p2.waitForTimeout(1500);
  let cc; try { cc = { code: 0, out: sh('python3', [CLI, 'cancel', 'cx-cli', '--reason', 'e2e'], env) }; } catch (e) { cc = { code: e.status, out: e.stdout }; }
  const okC = await waitSubj('gpu-bridge: cx-cli cancelled', 30000), rc = res('cx-cli');
  check(cc.code === 3 && /cancelling/.test(cc.out) && okC && rc.cancelledBy?.via === 'cli' && rc.cancelledWhile === 'running' && stx('cx-cli') === 4,
    `cx-cli: CLI cancel of a running job (exit ${cc.code}), beta stopped it: ${JSON.stringify((rc.error || '').slice(0, 80))}`);
  // 4. from a session, queued: cancelled outright
  sh('python3', [CLI, 'submit', 'who.js', '--id', 'cx-q', '--target', 'nosuchtab'], env);
  let cq; try { cq = sh('python3', [CLI, 'cancel', 'cx-q'], env); } catch (e) { cq = 'exit ' + e.status + ' ' + e.stdout; }
  check(/"cancelled"/.test(cq) && stx('cx-q') === 4 && (await wakes()).some((w) => w.body.includes('`cx-q` cancelled before it ran')), `cx-q: CLI cancel of a queued job: ${cq.trim()}`);
  // 5. beta cancels a job alpha is running: a request; alpha stops it
  sh('python3', [CLI, 'submit', 'hang.js', '--id', 'cx-other', '--target', 'alpha', '--timeout', '60000'], env);
  await waitSubj('gpu-bridge: claim cx-other'); await p2.waitForTimeout(6000);
  await twice(p2, 'cx-other');
  const okReq = await waitSubj('gpu-bridge: cancel cx-other', 20000);
  const midTxt = await rowTxt(p2, 'cx-other');
  const okO = await waitSubj('gpu-bridge: cx-other cancelled', 30000), ro = res('cx-other');
  check(okReq && okO && ro.tabName === 'alpha' && ro.cancelledBy?.tab === tabIds.beta && ro.cancelledWhile === 'running',
    `cx-other: beta asked, alpha stopped its job (${ro.status} in ${ro.tabName}, by ${JSON.stringify(ro.cancelledBy)}); beta's row meanwhile: ${JSON.stringify(midTxt.slice(0, 60))}`);
  // 6. a cancel request whose holder is gone (claim expired): any tab settles it
  sh('git', ['-C', 'clone', 'pull', '-q', 'origin', 'main']);
  fs.mkdirSync('clone/jobs/cx-orphan', { recursive: true }); fs.mkdirSync('clone/results/cx-orphan', { recursive: true });
  fs.writeFileSync('clone/jobs/cx-orphan/job.js', 'return 1;');
  fs.writeFileSync('clone/jobs/cx-orphan/job.json', JSON.stringify({ id: 'cx-orphan', created: Date.now(), target: 'nosuchtab', timeoutMs: 1000, inputs: {} }));
  fs.writeFileSync('clone/results/cx-orphan/claim.json', JSON.stringify({ tab: 'deadtab', at: Date.now() - 3600000 }));
  fs.writeFileSync('clone/results/cx-orphan/cancel.json', JSON.stringify({ at: Date.now(), by: { via: 'cli', session: 'x' } }));
  sh('git', ['-C', 'clone', 'add', 'jobs/cx-orphan', 'results/cx-orphan']); sh('git', ['-C', 'clone', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'orphan cancel']); sh('git', ['-C', 'clone', 'push', '-q', 'origin', 'HEAD:main']);
  const okS = await waitSubj('gpu-bridge: cx-orphan cancelled', 30000);
  check(okS && res('cx-orphan').status === 'cancelled' && cnt('gpu-bridge: cx-orphan cancelled') === 1, 'cx-orphan: a cancel request with an expired claim was settled once');
  console.log(`cancel: ${fails.length ? 'FAIL (' + fails.length + ' total)' : 'PASS'}`);
  // a fresh tab lists earlier results from the commit log and loads one on demand
  const p3 = await b.newPage(); await p3.goto('http://localhost:8765/?api=http://localhost:8766'); await p3.waitForTimeout(1500);
  await p3.fill('#token', 'test-token'); await p3.click('#connect'); await p3.waitForTimeout(10000);
  console.log('fresh tab history:', JSON.stringify(await p3.$$eval('.job', (e) => e.map((x) => x.querySelector('.id')?.textContent + ':' + x.querySelector('.st')?.textContent).slice(0, 12))));
  await p3.evaluate(() => { const d = document.querySelector('details[data-key="flaky-dead"]'); if (d) d.open = true; }); await p3.waitForTimeout(2000);
  console.log('fresh tab history, after:', JSON.stringify(await p3.$$eval('.job', (e) => e.map((x) => x.querySelector('.id')?.textContent + ':' + x.querySelector('.st')?.textContent).slice(0, 12))));
  console.log('fresh tab flaky-dead panel:', JSON.stringify(await p3.evaluate(() => document.querySelector('details[data-key="flaky-dead"]')?.textContent.slice(0, 300))));
  await p3.screenshot({ path: 'page3.png', fullPage: true });
  console.log('connNote:', await p.textContent('#connNote'));
  let fetchOut; try { fetchOut = sh('python3', [CLI, 'fetch', 'sq-1', '--out', path.join(S, 'out')], env); } catch (e) { fetchOut = e.stdout + e.stderr; }
  const f = JSON.parse(fetchOut);
  const sq = sh('python3', ['-c', `import numpy as np; a=np.load("${f.outputs.sq.npy}"); print(bool((a==np.arange(1,1025,dtype=np.float32)**2).all()), a[:3].tolist())`]).trim();
  console.log('sq-1:', f.status, 'logs', f.logs, 'meta', JSON.stringify(f.outputs.meta), 'decoded ok:', sq);
  console.log('bad-1 status:', st.trim());
  console.log('wake comments:', JSON.stringify(await (await fetch('http://localhost:8766/__comments')).json()));
  console.log('bridge:', sh('python3', [CLI, 'bridge'], env).trim());
  const subjects = sh('git', ['--git-dir', 'bare.git', 'log', '--format=%s', 'main']).trim().split('\n');
  console.log('runs per job (want 1 each):', JSON.stringify({ sq: subjects.filter((x) => x === 'gpu-bridge: sq-1 done').length, bad: subjects.filter((x) => x === 'gpu-bridge: bad-1 error').length, claims: subjects.filter((x) => x.startsWith('gpu-bridge: claim')).length, sqAll: subjects.filter((x) => /^gpu-bridge: sq-\d done$/.test(x)).length }));
  console.log('tab statuses:', JSON.stringify(await p.$$eval('.job .st', (e) => e.map((x) => x.textContent))), JSON.stringify(await p2.$$eval('.job .st', (e) => e.map((x) => x.textContent))));
  // per tab, a job's claim must come after that tab's previous result commit (no overlapping jobs in one tab)
  const commits = sh('git', ['--git-dir', 'bare.git', 'log', '--reverse', '--format=%H %s', 'main']).trim().split('\n').map((l) => { const i = l.indexOf(' '); return [l.slice(0, i), l.slice(i + 1)]; });
  const open = {}; let overlaps = 0; const tabOf = {};
  for (const [sha, subj] of commits) {
    let m = /^gpu-bridge: claim (\S+)$/.exec(subj);
    if (m) { const tab = JSON.parse(sh('git', ['--git-dir', 'bare.git', 'show', `${sha}:results/${m[1]}/claim.json`])).tab; tabOf[m[1]] = tab; if (open[tab]) overlaps++; open[tab] = m[1]; continue; }
    m = /^gpu-bridge: (?:release (\S+)|(\S+) (?:done|error|cancelled))$/.exec(subj); if (m) m[1] = m[1] || m[2];
    if (m && tabOf[m[1]] && open[tabOf[m[1]]] === m[1]) open[tabOf[m[1]]] = null;
  }
  console.log('overlapping jobs within a tab (want 0):', overlaps);
  console.log('repo log:', sh('git', ['--git-dir', 'bare.git', 'log', '--format=%s', 'main']).trim().split('\n').join(' | '));
  console.log('h-overflow:', await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), 'errors:', errs);
  await p.screenshot({ path: 'page.png', fullPage: true });
  await b.close(); web.close(); api.kill();
  if (fails.length) { console.error('E2E FAIL:', fails.join('; ')); process.exit(1); }
})().catch((e) => { console.error('E2E FAIL', e); process.exit(1); });
