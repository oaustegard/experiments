// The ilogs-lm weights for the page: downloaded once from Hugging Face at the pinned revision, checked against their
// sha256, and kept in the Cache API so a later visit starts without the 405 MB download. Works in a worker.
//
//   const { bytes, config, fromCache } = await loadModel({ onProgress: (got, total, fromCache) => ..., log });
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

async function fetchOk(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`fetch ${url}: HTTP ${r.status}`);
  return r;
}

export async function loadModel({ onProgress = () => {}, log = () => {} } = {}) {
  const url = HF.url("model.safetensors"), cfgUrl = HF.url("config.json");
  let cache = null;
  try { cache = await caches.open(CACHE); } catch (e) { log(`Cache API unavailable (${e.message}); the model will not be kept`); }
  let res = cache && await cache.match(url);
  const fromCache = !!res;
  if (!res) res = await fetchOk(url);
  const total = Number(res.headers.get("content-length")) || SIZE;
  const bytes = await readAll(res, total, (got, n) => onProgress(got, n, fromCache));
  if (!fromCache) {
    const h = hex(await crypto.subtle.digest("SHA-256", bytes));
    if (h !== HF.sha256) throw new Error(`model sha256 ${h} does not match ${HF.sha256}`);
  }
  let cfgRes = cache && await cache.match(cfgUrl);
  const cfgFresh = !cfgRes;
  if (!cfgRes) cfgRes = await fetchOk(cfgUrl);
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

export async function forgetModel() {
  return caches.delete(CACHE);
}
