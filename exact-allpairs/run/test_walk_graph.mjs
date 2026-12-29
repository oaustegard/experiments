// Check walk/web/graph.js against the python measurement, with no browser.
//
//   node run/test_walk_graph.mjs <dir with the page's five data files> walk/web/graph.js
//
// The data dir holds exact_idx.u32.bin, exact_score.f32.bin, labels.json, snippets.txt.gz
// and walk_meta.json, the five files models/exact-allpairs/ serves.
//
// The page builds its own adjacency and runs its own BFS; this asserts that the edge counts,
// component counts and hop medians it produces are the ones results/hop_distance.json and
// results/walk_graphs.json report, that every step of a path is a real edge with a real
// cosine, and that search only returns rows that hold the term.
import { readFileSync } from "node:fs";
const DIR = process.argv[2];
globalThis.fetch = async (url) => {
  const name = String(url).split("/").pop();
  const buf = readFileSync(`${DIR}/${name}`);
  return {
    ok: true,
    headers: { get: (h) => (h === "content-length" ? String(buf.length) : null) },
    body: null,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length),
    json: async () => JSON.parse(buf.toString("utf8")),
    text: async () => buf.toString("utf8"),
  };
};
const { pathToFileURL } = await import("node:url");
const { load, K } = await import(pathToFileURL(process.argv[3]).href);
const t0 = performance.now();
const c = await load();
const tLoad = performance.now() - t0;
const m = JSON.parse(readFileSync(`${DIR}/walk_meta.json`, "utf8"));
const checks = [];
const eq = (name, got, want) => checks.push([name, got, want, got === want]);
eq("rows", c.n, 55314);
eq("mutual edges", c.mutual.edges, m.walk_graphs.arms.mutual.edges);
eq("union edges", c.union.edges, m.walk_graphs.arms.union.edges);
eq("mutual giant", c.mutualComp.giantSize, m.hop_distance.giant_component);
eq("mutual components", c.mutualComp.sizes.length, m.hop_distance.components);
eq("union giant", c.unionComp.giantSize, m.walk_graphs.arms.union.giant_component);
eq("union components", c.unionComp.sizes.length, m.walk_graphs.arms.union.components);

// the hop distribution from the same page code, over random pairs in the giant component
let rs = 12345;
const rnd = () => ((rs = (rs * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
for (const which of ["mutual", "union"]) {
  const N = 4000, hops = [];
  let noPath = 0, worstMs = 0;
  for (let t = 0; t < N; t++) {
    const a = c.pick(which, rnd);
    let b; do { b = c.pick(which, rnd); } while (b === a);
    const s = performance.now();
    const p = c.path(a, b, which);
    worstMs = Math.max(worstMs, performance.now() - s);
    if (!p) { noPath++; continue; }
    hops.push(p.length - 1);
    // every consecutive pair must be a real edge with a real cosine
    for (let i = 0; i + 1 < p.length; i++) {
      const x = p[i], y = p[i + 1];
      let found = false;
      for (let q = c.graph(which).ptr[x]; q < c.graph(which).ptr[x + 1]; q++) if (c.graph(which).adj[q] === y) found = true;
      if (!found) throw new Error(`path step ${x}->${y} is not an edge of ${which}`);
      const cs = c.cos(x, y);
      if (!(cs > 0 && cs <= 1.001)) throw new Error(`step ${x}->${y} has cosine ${cs}`);
    }
  }
  hops.sort((p, q) => p - q);
  const med = hops[hops.length >> 1];
  const mean = hops.reduce((s, v) => s + v, 0) / hops.length;
  console.log(`${which}: ${hops.length} paths, median ${med}, mean ${mean.toFixed(3)}, max ${hops[hops.length - 1]}, noPath ${noPath}, worst BFS ${worstMs.toFixed(1)} ms`);
  eq(`${which} median matches python`, med, m.walk_graphs.arms[which].median_hops);
}

// search and text
const hits = c.search("transformer");
eq("search finds something", hits.length > 0, true);
const hasTerm = hits.every((r) => c.text(r).toLowerCase().includes("transformer"));
eq("every search hit holds the term", hasTerm, true);
eq("row 0 text non-empty", c.text(0).length > 10, true);
eq("last row has text or is a known gap", typeof c.text(c.n - 1), "string");
eq("loneliest is sorted", c.loneliest(5).map((r) => c.score[r * K + K - 1]).every((v, i, A) => i === 0 || A[i - 1] <= v), true);
const lonely = c.loneliest(1)[0];
eq("loneliest 10th-neighbour cosine below the median", c.score[lonely * K + K - 1] < 0.6, true);

console.log(`\nload ${tLoad.toFixed(0)} ms, heap ${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB, rss ${(process.memoryUsage().rss / 1048576).toFixed(0)} MB`);
let bad = 0;
for (const [n, got, want, ok] of checks) { if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${n}: ${got}${ok ? "" : ` (expected ${want})`}`); }
process.exit(bad ? 1 : 0);
