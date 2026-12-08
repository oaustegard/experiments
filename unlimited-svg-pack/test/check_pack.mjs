// web/pack.js against a built pack, over a local HTTP server (VERIFY 2 of the pack task).
//   node test/check_pack.mjs [--pack out/packs/q4] [--names test/pack_check_names.json] [--no-browser] [--port 0]
// Names come from test/check_pack.py (the same tensors it checked against the checkpoint). Checks, in Node's fetch:
//   - pack.bytes(leaf) equals the matching weights.bin slice for every array of every named record, and only the
//     shards holding those arrays were requested (never weights.bin), each once;
//   - the other call forms (bytes(rec, "w"), bytes(descriptor), typed, arrays), the errors, the progress callback;
//   - with the shards hidden from the manifest, HTTP Range requests give the same bytes;
// and in headless Chromium (Cache Storage): the same bytes (sha256), compressed shards land in the cache named with
// the manifest hash, and a second open reads them from the cache without touching the network.
import fs from "node:fs";
import http from "node:http";
import crypto from "node:crypto";
import path from "node:path";
import v8 from "node:v8";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { Pack } from "../web/pack.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const PACK = path.resolve(ROOT, arg("pack", "out/packs/q4"));
const NAMES = path.resolve(ROOT, arg("names", "test/pack_check_names.json"));
const manifestText = fs.readFileSync(path.join(PACK, "manifest.json"), "utf8");
const man = JSON.parse(manifestText);
const fixture = JSON.parse(fs.readFileSync(NAMES, "utf8"));
const fd = fs.openSync(path.join(PACK, "weights.bin"), "r");
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failures++; };

function slice(d) {   // the weights.bin bytes of a descriptor, read at a position (never the whole file)
  const b = Buffer.alloc(d.length);
  let got = 0;
  while (got < d.length) { const n = fs.readSync(fd, b, got, d.length - got, d.offset + got); if (!n) break; got += n; }
  return b;
}
const leafDesc = (leaf) => {
  const rec = man.tensors[leaf];
  if (rec) return rec;
  const k = leaf.lastIndexOf(".");
  return man.tensors[leaf.slice(0, k)][leaf.slice(k + 1)];
};
const sha = (u8) => crypto.createHash("sha256").update(u8).digest("hex");

// ---- server: /pack/ -> the pack dir, /nosh/ -> same without shards in the manifest (Range on weights.bin), /web/ -> web/
const log = [];
const MIME = { ".json": "application/json", ".gz": "application/gzip", ".bin": "application/octet-stream", ".js": "text/javascript", ".html": "text/html" };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  let file, body = null;
  const p = decodeURIComponent(url.pathname);
  if (p === "/page.html") { body = Buffer.from("<!doctype html><title>pack</title>"); file = "page.html"; }
  else if (p === "/nosh/manifest.json") { const m = { ...man }; delete m.shards; body = Buffer.from(JSON.stringify(m)); file = p; }
  else if (p.startsWith("/pack/") || p.startsWith("/nosh/") || p.startsWith("/ce/")) file = path.join(PACK, p.slice(p.indexOf("/", 1) + 1));
  else if (p.startsWith("/web/")) file = path.join(ROOT, "web", p.slice(5));
  else { res.writeHead(404).end(); return; }
  log.push({ path: p, range: req.headers.range || null });
  if (body) { res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "text/html", "Content-Length": body.length }).end(body); return; }
  if (!file.startsWith(PACK) && !file.startsWith(path.join(ROOT, "web")) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  const size = fs.statSync(file).size;
  const type = MIME[path.extname(file)] || "application/octet-stream";
  const m = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || "");
  if (m) {
    const a = +m[1], b = Math.min(+m[2], size - 1);
    res.writeHead(206, { "Content-Type": type, "Content-Length": b - a + 1, "Content-Range": `bytes ${a}-${b}/${size}` });
    fs.createReadStream(file, { start: a, end: b }).pipe(res);
  } else {
    const ce = p.startsWith("/ce/") && file.endsWith(".gz") ? { "Content-Encoding": "gzip" } : {};
    res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Cache-Control": "no-store", ...ce });
    fs.createReadStream(file).pipe(res);
  }
});
await new Promise((r) => server.listen(+arg("port", "0"), "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const leaves = fixture.tensors.flatMap((t) => t.leaves).sort((a, b) => leafDesc(a).offset - leafDesc(b).offset);
console.log(`pack ${PACK}: ${Object.keys(man.tensors).length} records, ${man.shards ? man.shards.length : 0} shards; checking ${fixture.tensors.length} records, ${leaves.length} arrays`);

try {
  // ---- Node, sharded
  const progress = [];
  const pack = await Pack.open(`${origin}/pack/`, { onProgress: (f, l) => progress.push([f, l]) });
  check(pack.hash === crypto.createHash("sha256").update(manifestText).digest("hex").slice(0, 16), `manifest hash ${pack.hash} equals sha256 of manifest.json`);
  check(pack.shards && pack.shards.length > 1, `manifest lists ${pack.shards?.length} shards`);
  log.length = 0;
  let bytesChecked = 0, bad = 0;
  for (const leaf of leaves) {
    const got = await pack.bytes(leaf);
    const want = slice(leafDesc(leaf));
    if (!(got instanceof Uint8Array) || got.length !== want.length || Buffer.compare(Buffer.from(got.buffer, got.byteOffset, got.length), want) !== 0) { bad++; console.log("  mismatch", leaf); }
    bytesChecked += want.length;
  }
  check(bad === 0, `pack.bytes equals the weights.bin slice for ${leaves.length} arrays (${(bytesChecked / 1e6).toFixed(1)} MB), ${bad} mismatches`);
  const wantShards = new Set(leaves.map((l) => pack.shards[pack.shardIndex(l)].file));
  const fetched = log.filter((r) => r.path.startsWith("/pack/")).map((r) => r.path.slice(6));
  check(fetched.every((f) => f.startsWith("shards/")) && !fetched.includes("weights.bin"), "no request for weights.bin or anything but shards");
  check(fetched.length === wantShards.size && new Set(fetched).size === wantShards.size && [...wantShards].every((f) => fetched.includes(f)),
    `fetched exactly the ${wantShards.size} shards that hold those arrays, once each (${fetched.length} requests of ${pack.shards.length} shards)`);
  check(progress.length > 0 && progress.every(([f]) => f >= 0 && f <= 1) && progress.at(-1)[0] > 0, `onProgress called ${progress.length} times, last ${progress.at(-1)?.[0].toFixed(3)}`);

  // call forms
  const q = fixture.tensors.find((t) => t.leaves.length > 1);
  const rec = pack.record(q.name);
  const w1 = await pack.bytes(q.name, "w"), w2 = await pack.bytes(rec.w), w3 = await pack.bytes(q.name + ".w");
  check(Buffer.compare(Buffer.from(w1), Buffer.from(w2)) === 0 && Buffer.compare(Buffer.from(w1), Buffer.from(w3)) === 0, `bytes(name,"w") = bytes(rec.w) = bytes("name.w") for ${q.name}`);
  const arr = await pack.arrays(q.name);
  check(Object.keys(arr).join() === q.leaves.map((l) => l.slice(l.lastIndexOf(".") + 1)).join(), `arrays() returns ${Object.keys(arr).join(",")}`);
  const vec = fixture.tensors.find((t) => t.leaves.length === 1 && man.tensors[t.name].dtype === "float32");
  const f32 = await pack.typed(vec.name);
  const ref = slice(man.tensors[vec.name]);
  check(f32 instanceof Float32Array && f32.length === ref.length / 4 && Buffer.compare(Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength), ref) === 0, `typed(${vec.name}) is a Float32Array of ${f32.length}`);
  check(pack.has(q.name) && pack.has(q.name + ".w") && !pack.has("nope"), "has()");
  for (const bad of ["nope", q.name]) {
    let err = null;
    try { await pack.bytes(bad); } catch (e) { err = e; }
    check(!!err, `bytes("${bad}") rejects: ${err && err.message.slice(0, 60)}`);
  }
  // a burst across shards: concurrent asks for one shard's arrays share one fetch
  log.length = 0;
  const burst = new Pack(pack.base, man, pack.hash, { parallel: 2 }, globalThis.fetch.bind(globalThis));
  const same = leaves.filter((l) => burst.shardIndex(l) === burst.shardIndex(leaves[0]));
  await Promise.all(same.map((l) => burst.bytes(l)));
  check(log.filter((r) => r.path.endsWith(".gz")).length === 1, `${same.length} concurrent asks within one shard made ${log.filter((r) => r.path.endsWith(".gz")).length} request`);

  // ---- Node, a host that sends the shards with Content-Encoding: gzip (fetch inflates them before pack.js sees them)
  {
    const ce = await Pack.open(`${origin}/ce/`);
    const some = leaves.filter((l) => leafDesc(l).length < 120e6).slice(-3);
    let ok = true;
    for (const l of some) { const g = await ce.bytes(l); ok = ok && Buffer.compare(Buffer.from(g), slice(leafDesc(l))) === 0; }
    check(ok, `Content-Encoding: gzip host: ${some.length} arrays equal`);
  }

  // ---- Node, no shards in the manifest: Range requests
  if (man.shards) {
    log.length = 0;
    const nosh = await Pack.open(`${origin}/nosh/`);
    const small = leaves.map((l) => [l, leafDesc(l).length]).sort((a, b) => a[1] - b[1]).slice(0, 4).map(([l]) => l);
    let ok = true;
    for (const l of small) { const g = await nosh.bytes(l); ok = ok && Buffer.compare(Buffer.from(g), slice(leafDesc(l))) === 0; }
    const ranges = log.filter((r) => r.range);
    check(ok && ranges.length === small.length, `without shards: ${small.length} arrays equal by ${ranges.length} Range requests, never the whole file`);
  }

  // ---- Node, every array of the pack in file order (--all): the whole pack streams through with bounded memory
  if (process.argv.includes("--all")) {
    const every = [];
    for (const [n, r] of Object.entries(man.tensors)) { if (r.offset !== undefined) every.push(n); else for (const k of ["w", "s", "b"]) if (r[k]) every.push(`${n}.${k}`); }
    const full = new Pack(`${origin}/pack/`, man, pack.hash, {}, globalThis.fetch.bind(globalThis));
    log.length = 0;
    v8.setFlagsFromString("--expose-gc");
    const gc = vm.runInNewContext("gc");
    const scratch = Buffer.alloc(Math.max(...every.map((l) => leafDesc(l).length)));   // one reused read buffer
    let n = 0, mb = 0, peak = 0, wrong = 0;
    gc();
    const base = process.memoryUsage().arrayBuffers;
    for (const l of every) {
      const d = leafDesc(l), got = await full.bytes(l);
      let at = 0;
      while (at < d.length) { const r = fs.readSync(fd, scratch, at, d.length - at, d.offset + at); if (!r) break; at += r; }
      if (Buffer.compare(Buffer.from(got.buffer, got.byteOffset, got.length), scratch.subarray(0, d.length)) !== 0) { wrong++; console.log("  mismatch", l); }
      n++; mb += got.length / 1e6;
      gc();
      peak = Math.max(peak, process.memoryUsage().arrayBuffers - base);
    }
    const big = Math.max(...man.shards.map((s) => s.bytes));
    const req = log.filter((r) => r.path.endsWith(".gz")).length;
    check(wrong === 0, `all ${n} arrays (${mb.toFixed(0)} MB) equal weights.bin slices`);
    check(req === man.shards.length, `${req} shard requests for ${man.shards.length} shards (each once, in order)`);
    check(peak < 3 * big + 100e6, `peak ArrayBuffer memory ${(peak / 1e6).toFixed(0)} MB; pack ${(man.bytes / 1e6).toFixed(0)} MB, largest shard ${(big / 1e6).toFixed(0)} MB (shards held by the pack's LRU, not the pack)`);
  }

  // ---- Chromium with Cache Storage
  if (!process.argv.includes("--no-browser")) {
    const { chromium } = createRequire(import.meta.url)("playwright");
    const browser = await chromium.launch({ args: ["--no-sandbox"] });
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.log("  [page error]", String(e).slice(0, 300)));
    await page.goto(`${origin}/page.html`);
    const seen = new Set();   // one array per shard (up to 8 shards), then the first few more
    const subset = leaves.filter((l) => leafDesc(l).length < 120e6 && !seen.has(pack.shardIndex(l)) && seen.add(pack.shardIndex(l)) && seen.size <= 8);
    for (const l of leaves) if (subset.length < 12 && !subset.includes(l) && leafDesc(l).length < 120e6) subset.push(l);
    subset.sort((a, b) => leafDesc(a).offset - leafDesc(b).offset);
    const want = subset.map((l) => sha(slice(leafDesc(l))));
    const run = (names) => page.evaluate(async ([base, names]) => {
      const { Pack } = await import("/web/pack.js");
      const t0 = performance.now();
      const pack = await Pack.open(base);
      const sums = [];
      for (const n of names) {
        const u8 = await pack.bytes(n);
        const d = new Uint8Array(await crypto.subtle.digest("SHA-256", u8));
        sums.push(Array.from(d, (b) => b.toString(16).padStart(2, "0")).join(""));
      }
      return { sums, hash: pack.hash, cacheName: pack.cacheName, stats: pack.stats, hasCache: !!pack.cache, keys: await caches.keys(), ms: performance.now() - t0 };
    }, [`${origin}/pack/`, names]);
    log.length = 0;
    const r1 = await run(subset);
    const net1 = log.filter((r) => r.path.endsWith(".gz")).length;
    check(r1.hasCache && JSON.stringify(r1.sums) === JSON.stringify(want), `chromium: ${subset.length} arrays have the weights.bin sha256 (${r1.stats.network.length} shards from the network)`);
    check(r1.keys.includes(`usvg-pack-${pack.hash}`), `chromium: Cache Storage holds "${r1.cacheName}" (named with the manifest hash)`);
    log.length = 0;
    const r2 = await run(subset);
    const net2 = log.filter((r) => r.path.endsWith(".gz")).length;
    check(JSON.stringify(r2.sums) === JSON.stringify(want) && net2 === 0 && r2.stats.network.length === 0 && r2.stats.cache.length === r1.stats.network.length + r1.stats.cache.length,
      `chromium: second open read ${r2.stats.cache.length} shards from Cache Storage, ${net2} shard requests (first run ${net1}, ${r1.ms.toFixed(0)} ms, then ${r2.ms.toFixed(0)} ms)`);
    // the cache holds the compressed bytes
    const sizes = await page.evaluate(async (name) => {
      const c = await caches.open(name);
      const out = [];
      for (const req of await c.keys()) { const b = new Uint8Array(await (await c.match(req)).arrayBuffer()); out.push([new URL(req.url).pathname.split("/").pop(), b.length, b[0] === 0x1f && b[1] === 0x8b]); }
      return out;
    }, r1.cacheName);
    const gzOk = sizes.length > 0 && sizes.every(([f, n, magic]) => magic && n === man.shards.find((s) => s.file.endsWith(f)).gzip);
    check(gzOk, `chromium: cached entries are the compressed shards (${sizes.length} files, gzip magic, sizes match the manifest)`);
    await browser.close();
  }
} finally {
  server.close();
  fs.closeSync(fd);
}
console.log(failures ? `FAILED: ${failures} check(s)` : "all checks passed");
process.exit(failures ? 1 : 0);
