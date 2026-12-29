// graph.js: the corpus's nearest-neighbour graph, in memory, and shortest paths through it.
//
// The page downloads the exact top-10 graph rather than recomputing it. The kernel next
// door computes the same graph on a GPU in 2.4 s, but it needs 170 MB of fp32 vectors to do
// it; the graph those vectors produce is 2.2 MB. A walk needs the graph in memory, and
// downloading it is the cheap way to get it there — which matters on a phone.
//
// One top-10 list reads three ways, and the reading changes the path length more than the
// geometry does:
//   mutual   i and j each in the other's top-10   47,733 of 55,314 rows, median 10 hops
//   union    either picks the other               55,258 rows, median 5 hops
// Both are built here from the same arrays.

const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/exact-allpairs";
export const K = 10;

async function bin(path, onProgress) {
  const r = await fetch(`${R2}/${path}`);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  const total = +(r.headers.get("content-length") || 0);
  if (!r.body || !onProgress) return new Uint8Array(await r.arrayBuffer());
  const reader = r.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress(got, total);
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

async function gunzip(bytes) {
  if (typeof DecompressionStream !== "function") throw new Error("this browser has no DecompressionStream");
  const ds = new DecompressionStream("gzip");
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return await new Response(stream).text();
}

/** Line offsets into one big text, so 55,314 snippets cost one string and one Int32Array. */
function lineIndex(text) {
  const n0 = text.length;
  const starts = [0];
  for (let i = 0; i < n0; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  if (starts[starts.length - 1] >= n0) starts.pop();
  return Int32Array.from(starts);
}

/** CSR adjacency for the union and mutual readings of a top-k out-edge list. */
function build(idx, n, k) {
  // every out-edge and its reverse, de-duplicated per node
  const degU = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    for (let s = 0; s < k; s++) {
      const j = idx[i * k + s];
      if (j === i || j >= n) continue;
      degU[i]++; degU[j]++;
    }
  }
  const pU = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) pU[i + 1] = pU[i] + degU[i];
  const fill = pU.slice(0, n);
  const raw = new Int32Array(pU[n]);
  for (let i = 0; i < n; i++) {
    for (let s = 0; s < k; s++) {
      const j = idx[i * k + s];
      if (j === i || j >= n) continue;
      raw[fill[i]++] = j;
      raw[fill[j]++] = i;
    }
  }
  // sort + dedupe each node's list; mark the mutual subset (a neighbour listed twice is mutual)
  const uAdj = new Int32Array(pU[n]);
  const mAdj = new Int32Array(pU[n]);
  const uPtr = new Int32Array(n + 1);
  const mPtr = new Int32Array(n + 1);
  let ua = 0, ma = 0;
  const buf = [];
  for (let i = 0; i < n; i++) {
    uPtr[i] = ua; mPtr[i] = ma;
    buf.length = 0;
    for (let a = pU[i]; a < pU[i + 1]; a++) buf.push(raw[a]);
    buf.sort((x, y) => x - y);
    for (let a = 0; a < buf.length;) {
      let b = a + 1;
      while (b < buf.length && buf[b] === buf[a]) b++;
      uAdj[ua++] = buf[a];
      if (b - a > 1) mAdj[ma++] = buf[a];   // seen from both ends = each picked the other
      a = b;
    }
  }
  uPtr[n] = ua; mPtr[n] = ma;
  return {
    union: { ptr: uPtr, adj: uAdj.subarray(0, ua), edges: ua / 2 },
    mutual: { ptr: mPtr, adj: mAdj.subarray(0, ma), edges: ma / 2 },
  };
}

/** Component label per node, and the size of each, for one CSR graph. */
function components(g, n) {
  const lab = new Int32Array(n).fill(-1);
  const q = new Int32Array(n);
  const sizes = [];
  for (let s = 0; s < n; s++) {
    if (lab[s] >= 0) continue;
    const c = sizes.length;
    let head = 0, tail = 0;
    q[tail++] = s; lab[s] = c;
    while (head < tail) {
      const v = q[head++];
      for (let a = g.ptr[v]; a < g.ptr[v + 1]; a++) {
        const w = g.adj[a];
        if (lab[w] < 0) { lab[w] = c; q[tail++] = w; }
      }
    }
    sizes.push(tail);
  }
  let big = 0;
  for (let i = 1; i < sizes.length; i++) if (sizes[i] > sizes[big]) big = i;
  return { label: lab, sizes, giant: big, giantSize: sizes[big] };
}

export class Corpus {
  constructor(d) { Object.assign(this, d); }

  /** The cosine on edge (a,b): whichever end lists the other. */
  cos(a, b) {
    for (let s = 0; s < K; s++) if (this.idx[a * K + s] === b) return this.score[a * K + s];
    for (let s = 0; s < K; s++) if (this.idx[b * K + s] === a) return this.score[b * K + s];
    return NaN;
  }

  text(row) {
    const s = this.starts[row];
    const e = row + 1 < this.starts.length ? this.starts[row + 1] - 1 : this.snippets.length;
    return this.snippets.slice(s, e);
  }

  handle(row) {
    const r = this.labels.rows[row];
    return r ? this.labels.authors[r[0]][1] : "?";
  }

  url(row) {
    const r = this.labels.rows[row];
    return r ? `https://bsky.app/profile/${this.labels.authors[r[0]][0]}/post/${r[1]}` : null;
  }

  graph(which) { return which === "union" ? this.union : this.mutual; }
  comp(which) { return which === "union" ? this.unionComp : this.mutualComp; }

  /** Shortest hop path a -> b, or null when they are in different components. */
  path(a, b, which = "mutual") {
    const g = this.graph(which);
    if (a === b) return [a];
    const c = this.comp(which);
    if (c.label[a] !== c.label[b]) return null;
    const n = this.n;
    const prev = this.scratchPrev || (this.scratchPrev = new Int32Array(n));
    const seen = this.scratchSeen || (this.scratchSeen = new Int32Array(n));
    const stamp = (this.stamp = (this.stamp || 0) + 1);
    const q = this.scratchQ || (this.scratchQ = new Int32Array(n));
    let head = 0, tail = 0;
    q[tail++] = a; seen[a] = stamp; prev[a] = -1;
    while (head < tail) {
      const v = q[head++];
      for (let p = g.ptr[v]; p < g.ptr[v + 1]; p++) {
        const w = g.adj[p];
        if (seen[w] === stamp) continue;
        seen[w] = stamp; prev[w] = v;
        if (w === b) {
          const out = [b];
          for (let x = v; x !== -1; x = prev[x]) out.push(x);
          return out.reverse();
        }
        q[tail++] = w;
      }
    }
    return null;
  }

  /** Rows of the giant component, for drawing a reachable pair. */
  pick(which, rng = Math.random) {
    const c = this.comp(which);
    const pool = which === "union" ? this.unionPool : this.mutualPool;
    return pool[(rng() * pool.length) | 0];
  }

  /** Rows whose tenth neighbour is furthest away: the corpus's loneliest posts. */
  loneliest(count = 60) {
    if (!this._lonely) {
      const order = Array.from({ length: this.n }, (_, i) => i);
      order.sort((x, y) => this.score[x * K + K - 1] - this.score[y * K + K - 1]);
      this._lonely = order;
    }
    return this._lonely.slice(0, count);
  }

  /** Case-folded substring search over the snippets, newest-first by row order. */
  search(term, limit = 40) {
    const q = term.trim().toLowerCase();
    if (q.length < 2) return [];
    if (!this.lower) this.lower = this.snippets.toLowerCase();
    const hits = [];
    let at = 0;
    while (hits.length < limit) {
      const f = this.lower.indexOf(q, at);
      if (f < 0) break;
      let lo = 0, hi = this.starts.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.starts[mid] <= f) lo = mid; else hi = mid - 1; }
      if (hits[hits.length - 1] !== lo) hits.push(lo);
      at = f + q.length;
    }
    return hits;
  }
}

export async function load(onStep) {
  const step = onStep || (() => {});
  step("graph", 0, 1);
  const idxBytes = await bin("exact_idx.u32.bin", (g, t) => step("graph", g, t));
  const idx = new Uint32Array(idxBytes.buffer, idxBytes.byteOffset, idxBytes.length / 4);
  const n = idx.length / K;

  step("text", 0, 1);
  const [snipBytes, scoreBytes, labels, meta] = await Promise.all([
    bin("snippets.txt.gz", (g, t) => step("text", g, t)),
    bin("exact_score.f32.bin"),
    fetch(`${R2}/labels.json`).then((r) => r.json()),
    fetch(`${R2}/walk_meta.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  const score = new Float32Array(scoreBytes.buffer, scoreBytes.byteOffset, scoreBytes.length / 4);
  step("build", 0, 1);
  const snippets = await gunzip(snipBytes);
  const starts = lineIndex(snippets);
  if (starts.length !== n) throw new Error(`snippets has ${starts.length} lines, graph has ${n} rows`);
  if (labels.rows.length !== n) throw new Error(`labels has ${labels.rows.length} rows, graph has ${n}`);

  const { union, mutual } = build(idx, n, K);
  const mutualComp = components(mutual, n);
  const unionComp = components(union, n);
  const poolOf = (c) => {
    const out = new Int32Array(c.giantSize);
    let at = 0;
    for (let i = 0; i < n; i++) if (c.label[i] === c.giant) out[at++] = i;
    return out;
  };
  step("build", 1, 1);
  return new Corpus({
    n, idx, score, snippets, starts, labels, meta, union, mutual,
    mutualComp, unionComp, mutualPool: poolOf(mutualComp), unionPool: poolOf(unionComp),
  });
}
