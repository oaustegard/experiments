// End-to-end check of page v12: the jsDelivr fallback (sw.js), split outputs, checkpoints, and a repo listing that GitHub cuts off.
// Run from a scratch directory: node /path/to/gpu-bridge/run/e2e_v12.js. Takes about 90 s. GPU_BRIDGE_WEB serves another copy
// of the page (an older one should fail the checks). It uses three ports from E2E_PORT (8767) up, so two can run at once.
// cdn.jsdelivr.net and raw.githubusercontent.com are mapped to a local server, where jsDelivr refuses what a test tells it to.
const { chromium } = require('playwright');
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), { execFileSync, spawn, spawnSync } = require('child_process');
const S = process.cwd(), WEB = process.env.GPU_BRIDGE_WEB || path.join(__dirname, '..', 'web'), CLI = process.env.GPU_BRIDGE_CLI || '/home/user/claude-workspace/scripts/gpu_bridge.py';
const PORT = Number(process.env.E2E_PORT) || 8767, API = `http://localhost:${PORT + 1}`, PAGE = `http://localhost:${PORT}`, CDNPORT = PORT + 2;
const sh = (cmd, args, env) => execFileSync(cmd, args, { encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [], check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
(async () => {
  for (const d of ['v12.git', 'v12seed', 'v12clone', 'v12out']) fs.rmSync(d, { recursive: true, force: true });
  sh('git', ['init', '-q', '--bare', '-b', 'main', 'v12.git']); sh('git', ['clone', '-q', 'v12.git', 'v12seed']);
  fs.writeFileSync('v12seed/README.md', 'comms\n');
  sh('git', ['-C', 'v12seed', 'add', '.']); sh('git', ['-C', 'v12seed', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init']); sh('git', ['-C', 'v12seed', 'push', '-q', 'origin', 'HEAD:main']);
  sh('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'k.pem', '-out', 'c.pem', '-days', '2', '-subj', '/CN=localhost']);
  const api = spawn('node', [path.join(__dirname, 'mockgh.js'), path.join(S, 'v12.git'), '20'], { stdio: 'inherit', env: { ...process.env, MOCK_PORT: String(PORT + 1) } });
  process.on('exit', () => api.kill());   // also when this script fails, or the next run would talk to this one's mock
  const web = http.createServer((q, r) => { const f = path.join(WEB, new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html')); let buf; try { buf = fs.readFileSync(f); } catch { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'text/html' }); r.end(buf); }).listen(PORT);
  // one repo's files, served by both hosts; jsDelivr answers 403 for the paths in `refuse`
  const SHA = 'a'.repeat(40), hits = [];
  const files = { 'm/ok.js': 'export const v = 1;', 'm/top.js': 'import { b } from "./sub/dep.js"; export const v = b + 1; export const text = await (await fetch(new URL("k.wgsl", import.meta.url))).text();',
    'm/sub/dep.js': 'export const b = 41;', 'm/k.wgsl': 'fn main() {}', 'm/data.bin': 'abcd' };
  const refuse = new Set(['m/top.js', 'm/sub/dep.js', 'm/k.wgsl', 'm/data.bin', 'm/gone.js']);
  const cdn = https.createServer({ key: fs.readFileSync('k.pem'), cert: fs.readFileSync('c.pem') }, (q, r) => {
    const host = q.headers.host.split(':')[0], u = new URL(q.url, 'https://x').pathname, H = { 'access-control-allow-origin': '*' };
    const f = host === 'cdn.jsdelivr.net' ? u.replace(`/gh/o/r@${SHA}/`, '') : u.replace(`/o/r/${SHA}/`, '');
    const code = host === 'cdn.jsdelivr.net' && refuse.has(f) ? 403 : files[f] === undefined ? 404 : 200;
    hits.push(`${host} ${f} ${code}`);
    r.writeHead(code, { ...H, 'x-content-type-options': 'nosniff', 'content-type': host === 'cdn.jsdelivr.net' && f.endsWith('.js') ? 'text/javascript' : 'text/plain' }); r.end(code === 200 ? files[f] : 'no');
  }).listen(CDNPORT);
  const env = { GPU_BRIDGE_REMOTE: path.join(S, 'v12.git'), GPU_BRIDGE_REPO: path.join(S, 'v12clone'), GPU_BRIDGE_API: API };
  const cli = (...a) => { const r = spawnSync('python3', [CLI, ...a], { encoding: 'utf8', env: { ...process.env, ...env } }); let out = null; try { out = JSON.parse(r.stdout); } catch {} return { code: r.status, out, err: r.stderr }; };
  const submit = (id, code, ...a) => { fs.writeFileSync(`${id}.js`, code); const r = cli('submit', `${id}.js`, '--id', id, ...a); if (r.code) throw new Error(r.err); };
  const subj = () => sh('git', ['--git-dir', 'v12.git', 'log', '--format=%s', 'main']).trim().split('\n');
  const ended = async (id, ms = 40000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(300)) if (subj().some((x) => new RegExp(`^gpu-bridge: ${id} (done|error|cancelled)$`).test(x))) return true; return false; };
  const onBranch = () => sh('git', ['--git-dir', 'v12.git', 'ls-tree', '-r', '--name-only', 'main']).trim().split('\n');

  const b = await chromium.launch({ args: ['--proxy-server=direct://', '--ignore-certificate-errors', `--host-resolver-rules=MAP cdn.jsdelivr.net:443 127.0.0.1:${CDNPORT}, MAP raw.githubusercontent.com:443 127.0.0.1:${CDNPORT}`] });
  const open = async (name, opts = {}) => { const c = await b.newContext(opts), p = await c.newPage(); p.on('pageerror', (e) => console.log('pageerror', name, e.message));
    await p.goto(`${PAGE}/?api=${API}&name=${name}&retryWaits=300&partBytes=1001&checkpointMs=300`); await p.waitForTimeout(1500); await p.fill('#token', 'x'); await p.click('#connect'); await p.waitForTimeout(1200); return p; };
  const p = await open('sw'), base = `https://cdn.jsdelivr.net/gh/o/r@${SHA}/m`;

  // 1. jsDelivr refuses a module, a module it imports, and a file that one fetches
  submit('imp', `const m = await ctx.importModule("${base}/top.js"), ok = await ctx.importModule("${base}/ok.js"); return { v: m.v, text: m.text, ok: ok.v, bytes: (await ctx.fetchBytes("${base}/data.bin")).length };`, '--target', 'sw');
  submit('gone', `await import("${base}/gone.js");`, '--target', 'sw');
  await ended('imp'); await ended('gone');
  const imp = cli('fetch', 'imp').out, gone = cli('fetch', 'gone').out;
  check(imp?.status === 'done' && imp.outputs.v === 42 && imp.outputs.text === 'fn main() {}' && imp.outputs.bytes === 4 && !imp.attempts, `imports and fetches that jsDelivr refuses are served from GitHub, first try (${imp?.status}, ${JSON.stringify(imp?.outputs)})`);
  check((imp?.logs || []).filter((l) => /^\[bridge\] jsDelivr failed \(HTTP 403\)/.test(l)).length === 4, `the job's log names the 4 files served from the fallback`);
  check(hits.includes('cdn.jsdelivr.net m/ok.js 200') && !hits.some((h) => h.startsWith('raw.githubusercontent.com m/ok.js')), 'a file jsDelivr does serve still comes from jsDelivr');
  check(gone?.status === 'error', `a file neither host has is still an error (${gone?.status})`);
  check(cli('bridge').out?.tabs?.find((t) => t.name === 'sw')?.mirror === true, 'the tab reports that its worker goes through the service worker');
  // the same browser without service workers: module imports fail as before, ctx.fetchBytes falls back by itself
  const q = await open('nosw', { serviceWorkers: 'block' });
  submit('nosw-fetch', `return { bytes: (await ctx.fetchBytes("${base}/data.bin")).length };`, '--target', 'nosw');
  await ended('nosw-fetch');
  const nf = cli('fetch', 'nosw-fetch').out;
  check(nf?.status === 'done' && nf.outputs.bytes === 4 && !nf.attempts, `without a service worker ctx.fetchBytes retries on GitHub (${nf?.status})`);
  check(cli('bridge').out?.tabs?.find((t) => t.name === 'nosw')?.mirror === false, 'and that tab reports no service worker');
  await q.close();

  // 2. outputs over the part size, on a GitHub that refuses larger blobs
  await fetch(`${API}/__limits?blob=1500`);
  submit('big', 'return { a: Float32Array.from({ length: 1024 }, (_, i) => i * 0.5), small: new Uint8Array([1, 2, 3]), nested: { h: new Uint16Array(700).fill(7) } };', '--target', 'sw');
  await ended('big');
  const big = cli('fetch', 'big', '--out', 'v12out/big').out;
  const okBig = big?.status === 'done' && sh('python3', ['-c', 'import numpy as np; a=np.load("v12out/big/a.npy"); h=np.load("v12out/big/nested.h.npy"); s=np.load("v12out/big/small.npy"); print(a.dtype==np.float32 and (a==np.arange(1024)*0.5).all() and h.shape==(700,) and (h==7).all() and s.tolist()==[1,2,3])']).trim() === 'True';
  check(okBig && onBranch().filter((x) => x.startsWith('results/big/a.bin.')).length === 5, `a 4,096-byte array went up in 5 parts and came back whole (${big?.status} ${big?.error || ''})`);

  // 3. checkpoints: kept when the job times out, deleted when it finishes, visible while it runs
  const loop = (n, tail) => `const w = new Float32Array(600); let saves = 0;
for (let i = 1; i <= ${n}; i++) { w.fill(i); ctx.progress(i / ${n}, "step " + i); ctx.log("step", i); const r = await ctx.checkpoint(() => ({ step: i, w }), { everyMs: 300 }); if (r.saved) saves++; await new Promise((r) => setTimeout(r, 100)); }
${tail}`;
  submit('ck-hang', loop(25, 'await new Promise(() => {});'), '--target', 'sw', '--timeout', '9000');
  let mid = null; for (const t = Date.now(); !mid && Date.now() - t < 12000; await wait(200)) { const s = cli('status', 'ck-hang'); if (s.code === 3 && s.out.checkpoint) mid = s.out; }
  check(mid?.status === 'pending' && mid.claimedBy?.name === 'sw' && mid.checkpoint.n >= 1 && /^step \d+$/.test(mid.checkpoint.progress?.s || ''), `status shows a running job's holder and checkpoint: ${JSON.stringify(mid)}`);
  await ended('ck-hang');
  const hang = cli('fetch', 'ck-hang', '--out', 'v12out/hang');
  const step = hang.out?.checkpoint?.outputs?.step, okW = step && sh('python3', ['-c', `import numpy as np; w=np.load("v12out/hang/partial/_ckpt.w.npy"); print(w.shape==(600,) and (w==${step}).all())`]).trim() === 'True';
  check(hang.code === 1 && hang.out?.status === 'error' && hang.out.checkpoint?.n >= 2 && okW && /Timed out .*Checkpoint \d+, saved/.test(hang.out.error), `a timed-out job keeps its last checkpoint: step ${step}, n ${hang.out?.checkpoint?.n}, ${JSON.stringify(hang.out?.error)}`);
  submit('ck-done', loop(10, 'const bad = await ctx.checkpoint({ f: () => 1 }, { everyMs: 300 }); await new Promise((r) => setTimeout(r, 400)); const bad2 = await ctx.checkpoint({ f: () => 1 }, { everyMs: 300 }); return { saves, w, bad: bad2 };'), '--target', 'sw');
  await ended('ck-done');
  const cd = cli('fetch', 'ck-done', '--out', 'v12out/cd').out;
  check(cd?.status === 'done' && cd.outputs.saves >= 1 && !cd.checkpoint && !onBranch().some((x) => x.startsWith('results/ck-done/_ckpt')), `a finished job leaves no checkpoint behind (${cd?.status}, ${cd?.outputs?.saves} saves)`);

  check(cd?.outputs?.bad?.saved === false && /clone/i.test(cd.outputs.bad.reason), `a checkpoint value that can't be sent is reported and the job goes on: ${JSON.stringify(cd?.outputs?.bad)}`);

  // 4. (logs/ sorts between jobs/ and results/, so every job stays listed while its result is cut, as in the real repo.) GitHub cuts the repo listing off after N entries: finished jobs must not run again
  const claims = () => subj().filter((x) => x.startsWith('gpu-bridge: claim')).sort().join('\n');
  for (let i = 0; i < 4; i++) { fs.mkdirSync(`v12seed/logs/s${i}`, { recursive: true }); for (let k = 0; k < 20; k++) fs.writeFileSync(`v12seed/logs/s${i}/${k}.json`, '{}'); }
  sh('git', ['-C', 'v12seed', 'pull', '-q', 'origin', 'main']); sh('git', ['-C', 'v12seed', 'add', '.']); sh('git', ['-C', 'v12seed', '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'logs']);
  const before = claims(), total = onBranch().length + 80, cut = onBranch().filter((x) => x < 'logs').length + 40;   // 40 of the 80 log files, and no result
  await fetch(`${API}/__limits?tree=${cut}`);
  sh('git', ['-C', 'v12seed', 'push', '-q', 'origin', 'HEAD:main']);
  await wait(12000);
  check(claims() === before, `listing cut at ${cut} of ${total} entries: no finished job was claimed again`);
  submit('after-cut', 'return { ok: 1 };', '--target', 'sw'); await ended('after-cut');
  check(cli('status', 'after-cut').code === 0, 'and a new job still runs');
  await fetch(`${API}/__limits?tree=6`);
  const before2 = claims(); submit('too-long', 'return { ok: 1 };', '--target', 'sw'); await wait(9000);
  const body = await p.textContent('body');
  check(claims() === before2 && /too long for GitHub to return whole/.test(body), 'when even one directory is cut off, the tab runs nothing and says why');
  await fetch(`${API}/__limits?tree=100000`); await ended('too-long');
  check(cli('status', 'too-long').code === 0, 'and it goes on once the listing fits');

  console.log(fails.length ? `v12: FAIL (${fails.length})` : 'v12: PASS');
  await b.close(); web.close(); cdn.close(); api.kill(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
