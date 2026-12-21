// Minimal GitHub REST mock over a real bare repo: just the calls the bridge page makes.
const http = require('http'), { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const BARE = process.argv[2], LATENCY = Number(process.argv[3] || 0); const comments = [];   // LATENCY ms per request, like a slow uplink
// Pull requests: the legacy wake PR (#1, wake/sessions), an unrelated one, and any in $MOCK_PRS (JSON list).
const prs = [{ number: 7, state: 'open', head: { ref: 'feature' } }, { number: 1, state: 'open', head: { ref: 'wake/sessions' } }, ...JSON.parse(process.env.MOCK_PRS || '[]')];
let limits = { tree: Infinity, blob: Infinity };   // set with /__limits?tree=N&blob=BYTES
const wakes = [];   // {pr, body} per comment
const git = (args, opts = {}) => execFileSync('git', ['--git-dir', BARE, ...args], { encoding: opts.buf ? null : 'utf8', input: opts.input, env: { ...process.env, ...(opts.env || {}) } });
const send = (res, code, body, headers = {}) => { res.writeHead(code, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'ETag', 'Content-Type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json', ...headers }); res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH' }); return res.end(); }
  let body = ''; req.on('data', (c) => body += c); req.on('end', () => setTimeout(() => {
    try {
      const u = new URL(req.url, 'http://x'), p = u.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, ''), j = body ? JSON.parse(body) : null;
      if (req.url === '/__comments') return send(res, 200, comments);
      if (req.url === '/__wakes') return send(res, 200, wakes);
      if (req.url === '/__prs') return send(res, 200, prs);
      if (p === '' ) return send(res, 200, { full_name: 'o/r', permissions: { push: true } });
      if (p === '/commits/main') { const sha = git(['rev-parse', 'main']).trim(); if (req.headers['if-none-match'] === `"${sha}"`) { res.writeHead(304, { 'Access-Control-Allow-Origin': '*' }); return res.end(); } return send(res, 200, { sha, commit: { tree: { sha: git(['rev-parse', 'main^{tree}']).trim() } } }, { ETag: `"${sha}"` }); }
      if (p === '/commits') return send(res, 200, git(['log', '--format=%H%x09%cI%x09%s', '-n', u.searchParams.get('per_page') || '30', 'main']).trim().split('\n').map((l) => { const [sha, date, message] = l.split('\t'); return { sha, commit: { message, committer: { date } } }; }));
      let m;
      if (p === '/__limits') { limits = { ...limits, ...Object.fromEntries([...u.searchParams].map(([k, v]) => [k, Number(v)])) }; return send(res, 200, limits); }
      if ((m = /^\/git\/trees\/(\w+)$/.exec(p)) && req.method === 'GET') {   // like GitHub: a long recursive listing is cut off, with only `truncated` to say so
        const all = git(['ls-tree', ...(u.searchParams.get('recursive') ? ['-r'] : []), m[1]]).trim().split('\n').filter(Boolean).map((l) => { const [meta, path] = l.split('\t'); const [mode, type, sha] = meta.split(' '); return { path, mode, type, sha }; });
        return send(res, 200, { tree: all.slice(0, limits.tree), truncated: all.length > limits.tree });
      }
      if ((m = /^\/git\/blobs\/(\w+)$/.exec(p))) return send(res, 200, git(['cat-file', 'blob', m[1]], { buf: true }));
      if (p === '/git/blobs' && Buffer.from(j.content, j.encoding === 'base64' ? 'base64' : 'utf8').includes('mock-reject-blob')) return send(res, 422, { message: 'mock: blob rejected' });   // lets e2e fail a result commit
      if (p === '/git/blobs' && Buffer.byteLength(j.content) > limits.blob) return send(res, 422, { message: 'Sorry, your input was too large to process.' });
      if (p === '/git/blobs') return send(res, 201, { sha: git(['hash-object', '-w', '--stdin'], { input: j.encoding === 'base64' ? Buffer.from(j.content, 'base64') : Buffer.from(j.content) }).trim() });
      if (p === '/git/ref/heads/main') return send(res, 200, { object: { sha: git(['rev-parse', 'main']).trim() } });
      if ((m = /^\/git\/commits\/(\w+)$/.exec(p))) return send(res, 200, { tree: { sha: git(['rev-parse', m[1] + '^{tree}']).trim() } });
      if (p === '/git/trees' && j.tree.some((e) => e.sha === null && !git(['ls-tree', j.base_tree, '--', e.path]).trim())) return send(res, 422, { message: 'GitRPC::BadObjectState' });
      if (p === '/git/trees') { const idx = path.join(os.tmpdir(), 'idx-' + Date.now() + Math.random()); const env = { GIT_INDEX_FILE: idx }; git(['read-tree', j.base_tree], { env }); for (const e of j.tree) { if (e.sha === null) git(['update-index', '--index-info'], { env, input: `0 ${'0'.repeat(40)}\t${e.path}\n` }); else git(['update-index', '--add', '--cacheinfo', `${e.mode},${e.sha},${e.path}`], { env }); } const t = git(['write-tree'], { env }).trim(); fs.rmSync(idx, { force: true }); return send(res, 201, { sha: t }); }
      if (p === '/git/commits') return send(res, 201, { sha: git(['-c', 'user.name=page', '-c', 'user.email=p@p', 'commit-tree', j.tree, ...j.parents.flatMap((x) => ['-p', x]), '-m', j.message]).trim() });
      if (p === '/git/refs/heads/main' && req.method === 'PATCH') { const old = git(['rev-parse', 'main']).trim(); try { git(['merge-base', '--is-ancestor', old, j.sha]); } catch { return send(res, 422, { message: 'Update is not a fast forward' }); } git(['update-ref', 'refs/heads/main', j.sha, old]); return send(res, 200, { object: { sha: j.sha } }); }
      if (p === '/pulls' && req.method === 'GET') {
        const st = u.searchParams.get('state') || 'open', head = u.searchParams.get('head');
        return send(res, 200, prs.filter((x) => (st === 'all' || x.state === st) && (!head || x.head.ref === head.split(':')[1])).sort((a, b) => b.number - a.number));
      }
      if (p === '/pulls' && req.method === 'POST') {
        if (prs.some((x) => x.head.ref === j.head)) return send(res, 422, { message: 'A pull request already exists for ' + j.head });
        try { git(['rev-parse', '--verify', 'refs/heads/' + j.head]); } catch { return send(res, 422, { message: 'head invalid' }); }
        const pr = { number: Math.max(...prs.map((x) => x.number)) + 1, state: 'open', head: { ref: j.head }, base: { ref: j.base }, title: j.title };
        prs.push(pr); return send(res, 201, pr);
      }
      if ((m = /^\/pulls\/(\d+)$/.exec(p))) { const pr = prs.find((x) => x.number === +m[1]); if (!pr) return send(res, 404, { message: 'no PR' }); if (req.method === 'PATCH') Object.assign(pr, j); return send(res, 200, pr); }
      if (p === '/git/refs' && req.method === 'POST') { try { git(['rev-parse', '--verify', j.ref]); return send(res, 422, { message: 'Reference already exists' }); } catch {} git(['update-ref', j.ref, j.sha]); return send(res, 201, { ref: j.ref, object: { sha: j.sha } }); }
      if ((m = /^\/issues\/(\d+)\/comments$/.exec(p)) && req.method === 'POST') {
        if (!prs.some((x) => x.number === +m[1])) return send(res, 404, { message: 'no PR' });
        comments.push(j.body); wakes.push({ pr: +m[1], body: j.body }); return send(res, 201, { id: comments.length });
      }
      send(res, 404, { message: 'mock: ' + req.method + ' ' + p });
    } catch (e) { send(res, 500, { message: String(e) }); }
  }, LATENCY));
}).listen(Number(process.env.MOCK_PORT) || 8766);
