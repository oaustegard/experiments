// The ilogs-lm weights for the page: downloaded once from Hugging Face at the pinned revision, checked against their
// sha256, and kept in the Cache API so a later visit starts without the 405 MB download. Works in a worker.
//
//   const { bytes, config, fromCache } = await loadModel({ onProgress: (got, total, fromCache) => ..., log });
//   const files = await loadCodecFiles({ log });   the tokenizer and the pair dictionary, for decoding archives
import { HF } from "./source.js";

const CACHE = "ilogs-web-model";
const SIZE = 405275820;   // model.safetensors at HF.rev; used when the response carries no Content-Length

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function readAll(res, total, onProgress) {
  const out = new Uint8Array(total);
  const reader = res.body.getReader();
  let got = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > total) throw new Error(`model: more than the expected ${total} bytes`);
    out.set(value, got);
    got += value.length;
    const now = performance.now();
    if (now - last > 100) { onProgress(got, total); last = now; }
  }
  if (got !== total) throw new Error(`model: got ${got} of ${total} bytes`);
  onProgress(got, total);
  return out;
}

async function fetchOnce(url) {
  const r = await fetch(url);
  if (!r.ok) throw Object.assign(new Error(`fetch ${url}: HTTP ${r.status}`), { status: r.status });
  return r;
}

// Hugging Face downloads fail now and then (a reset connection, a 429 or 5xx on the CDN redirect). Retry those, three
// times with backoff; a 4xx other than 429 means the URL is wrong, and retrying would not help.
const RETRY_MS = [1000, 3000, 8000];
async function withRetry(what, fn, log) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      const permanent = e.status && e.status !== 429 && e.status < 500;
      if (permanent || i === RETRY_MS.length) throw e;
      log(`${what}: ${e.message}; retrying in ${RETRY_MS[i] / 1000} s`);
      await new Promise((r) => setTimeout(r, RETRY_MS[i]));
    }
  }
}
const fetchOk = (url, log = () => {}) => withRetry(url.split("/").pop(), () => fetchOnce(url), log);

export async function loadModel({ onProgress = () => {}, log = () => {} } = {}) {
  const url = HF.url("model.safetensors"), cfgUrl = HF.url("config.json");
  let cache = null;
  try { cache = await caches.open(CACHE); } catch (e) { log(`Cache API unavailable (${e.message}); the model will not be kept`); }
  let res = cache && await cache.match(url);
  const fromCache = !!res;
  const progress = (got, n) => onProgress(got, n, fromCache);
  let bytes;
  if (res) bytes = await readAll(res, Number(res.headers.get("content-length")) || SIZE, progress);
  else bytes = await withRetry("model download", async () => {   // a broken stream restarts the download
    const r = await fetchOnce(url);
    return readAll(r, Number(r.headers.get("content-length")) || SIZE, progress);
  }, log);
  const total = bytes.length;
  if (!fromCache) {
    const h = hex(await crypto.subtle.digest("SHA-256", bytes));
    if (h !== HF.sha256) throw new Error(`model sha256 ${h} does not match ${HF.sha256}`);
  }
  let cfgRes = cache && await cache.match(cfgUrl);
  const cfgFresh = !cfgRes;
  if (!cfgRes) cfgRes = await fetchOk(cfgUrl, log);
  const cfgText = await cfgRes.text();
  const config = JSON.parse(cfgText);
  if (cache && !fromCache) {
    try {
      await cache.put(url, new Response(bytes, { headers: { "content-length": String(total) } }));
      if (cfgFresh) await cache.put(cfgUrl, new Response(cfgText));
      const persisted = await navigator.storage?.persist?.();
      log(`model cached${persisted ? " (persistent storage granted)" : ""}`);
    } catch (e) { log(`could not cache the model: ${e.message}`); }
  }
  return { bytes, config, fromCache };
}

// The decoder's other files, from the same revision: the tokenizer (ids to text) and the model's pair dictionary. Small
// (7 MB together), so each is checked against its sha256 on every load, cached or not.
export const CODEC_FILES = {
  tokenizer: { f: "tokenizer.json", sha256: "c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539" },
  tokenizerConfig: { f: "tokenizer_config.json", sha256: "3c04ed3ca964ea2f6b2b5faf0dc4d31aec1cb1e8b4bcf63f402d295046b422b5" },
  pairs: { f: "pairs/p4096_a1bg/pairs.npy", sha256: "93a4d9cbc8bc3b96845f4a2e94b4210806894f6e89a71db269cbca85d9ffbcb9" },
};

//   const { tokenizer, tokenizerConfig, pairs } = await loadCodecFiles({ log });   each a Uint8Array
export async function loadCodecFiles({ log = () => {} } = {}) {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch { /* reported by loadModel */ }
  const out = {};
  for (const [k, { f, sha256 }] of Object.entries(CODEC_FILES)) {
    const url = HF.url(f);
    let res = cache && await cache.match(url);
    const fresh = !res;
    const bytes = res ? new Uint8Array(await res.arrayBuffer())
      : await withRetry(f, async () => new Uint8Array(await (await fetchOnce(url)).arrayBuffer()), log);
    const h = hex(await crypto.subtle.digest("SHA-256", bytes));
    if (h !== sha256) {
      if (!fresh) await cache.delete(url);
      throw new Error(`${f}: sha256 ${h} does not match ${sha256}${fresh ? "" : " (dropped from the cache; load again)"}`);
    }
    if (cache && fresh) {
      try { await cache.put(url, new Response(bytes)); } catch (e) { log(`could not cache ${f}: ${e.message}`); }
    }
    out[k] = bytes;
  }
  return out;
}

export async function forgetModel() {
  return caches.delete(CACHE);
}
