// model-packs: serves browser model packs from the austegard-media R2 bucket at
// https://model-packs.austegard.workers.dev/<key>, for pages and extensions that need a
// production URL (r2.dev public URLs are rate-limited and meant for development).
//
// Only the keys in ALLOWED are served: a prefix ending in "/" covers the files under it, any other
// entry is one exact key. Everything else in the bucket is 404. GET and HEAD, Range requests (206),
// conditional requests (304), CORS for any origin, and a one-year immutable cache, so list only packs
// that are never rewritten in place.
//
// Objects stored pre-compressed (Content-Encoding br or gzip in their R2 metadata, such as pandoc.wasm,
// the Kokoro ONNX file and the Whisper weight parts) go out byte for byte with that header, so the
// browser decodes them; Range is ignored for them, since a byte range of a compressed stream is useless.
//
// Edge cache: a plain GET of an uncompressed object (no Range, no If-None-Match) is looked up in the
// Cloudflare location's cache and stored there after an R2 read; X-Pack-Cache says HIT or MISS. The Cache
// API does nothing on *.workers.dev, so this only takes effect once the Worker also answers on a custom
// domain in a Cloudflare zone; on workers.dev every response is a MISS (checked 2026-11-30, IAD and DFW).

const ALLOWED = [
  "sparseup-v2/int8-v1/",                                   // SemanticHistory extension, sparseup-v2 pack demo, post-search
  "nemotron-parse-pack/v35i8/",                             // anything-to-text, nemotron-parse-pack page
  "models/monad-chat/v1/",                                  // Monad chat
  "models/whisper-pack/tiny-r63/", "models/whisper-pack/tiny.en-r63/",
  "models/whisper-pack/base-r63/", "models/whisper-pack/base.en-r63/",
  "models/whisper-pack/small-r63/", "models/whisper-pack/small.en-r63/",
  "models/whisper-pack/turbo-en-r15/", "models/whisper-pack/turbo-t4r31/",   // anything-to-text, whisper-pack page
  "models/cohere-transcribe-pack/nano-g128/",               // anything-to-text, cohere-transcribe-pack page
  "models/tinyasr-web/c2e03f2/",                            // anything-to-text (TinyASR packs, one folder per upstream commit)
  "kokoro-web/kokoro-v1.0-web-20261113.onnx",              // Kokoro Voice, kokoro-web page
  "models/pandoc/pandoc-3.10-b47c9de52b5b.wasm",            // anything-to-text
  "models/skimmer-vs-provence/web/mix-squad-hotpot-v1/",    // page-skimmer extension (browser-extensions)
  "ettin-native/leafirc-t4-w8L63/",                       // GitHub Nav extension (browser-extensions github-nav)
  "models/wgsl-image-diffusion/",                           // wgsl-image-diffusion page: models, student, upsampler (replaced in place)
  "data/wgsl-image-diffusion/", "data/wgsl-conv-train/",    // GPU-bridge training jobs (r2.dev rate-limits them)
];
// Prefixes whose objects are replaced in place: short cache, and the query string (?v=) is part of the cache key.
const MUTABLE = ["models/wgsl-image-diffusion/", "data/wgsl-image-diffusion/", "data/wgsl-conv-train/"];

const allowed = (key) => !key.includes("..") &&
  ALLOWED.some((p) => (p.endsWith("/") ? key.startsWith(p) && key.length > p.length : key === p));

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Range, If-None-Match",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range, Content-Encoding, ETag, Accept-Ranges, X-Pack-Cache",
  "Access-Control-Max-Age": "86400",
  "Cross-Origin-Resource-Policy": "cross-origin",
};

export default {
  async fetch(req, env, ctx) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("method not allowed", { status: 405, headers: { ...CORS, Allow: "GET, HEAD, OPTIONS" } });
    const url = new URL(req.url);
    const key = decodeURIComponent(url.pathname.slice(1));
    if (!allowed(key)) return new Response("not found", { status: 404, headers: CORS });

    // Edge cache for plain GETs (the full object, no validator): checked before touching R2.
    const plain = req.method === "GET" && !req.headers.has("Range") && !req.headers.has("If-None-Match");
    const mutable = MUTABLE.some((p) => key.startsWith(p));
    const cacheKey = new Request(url.origin + url.pathname + (mutable ? url.search : ""), { method: "GET" });
    const cache = caches.default;
    if (plain) {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const r = new Response(hit.body, hit);
        r.headers.set("X-Pack-Cache", "HIT");
        return r;
      }
    }

    const head = await env.BUCKET.head(key);
    if (!head) return new Response("not found", { status: 404, headers: CORS });
    const encoded = !!head.httpMetadata?.contentEncoding;
    const h = new Headers(CORS);
    head.writeHttpMetadata(h);
    h.set("ETag", head.httpEtag);
    h.set("Cache-Control", mutable ? "public, max-age=600" : "public, max-age=31536000, immutable");
    if (!encoded) h.set("Accept-Ranges", "bytes");
    if (req.method === "HEAD") {
      h.set("Content-Length", String(head.size));
      return new Response(null, { headers: h, encodeBody: encoded ? "manual" : "automatic" });
    }

    // R2 reports a range for some full reads too, so only a request that asked for one gets a 206.
    const ranged = !encoded && req.headers.has("Range");
    const obj = await env.BUCKET.get(key, { onlyIf: req.headers, ...(ranged ? { range: req.headers } : {}) });
    if (!obj) return new Response("not found", { status: 404, headers: CORS });
    if (!("body" in obj)) return new Response(null, { status: 304, headers: h });   // If-None-Match matched
    if (encoded) {
      h.set("Content-Length", String(obj.size));
      return new Response(obj.body, { headers: h, encodeBody: "manual" });
    }
    if (ranged && obj.range) {
      const off = obj.range.offset ?? (obj.range.suffix != null ? obj.size - obj.range.suffix : 0);
      const len = obj.range.length ?? (obj.range.suffix ?? obj.size - off);
      h.set("Content-Range", `bytes ${off}-${off + len - 1}/${obj.size}`);
      h.set("Content-Length", String(len));
      return new Response(obj.body, { status: 206, headers: h });
    }
    h.set("Content-Length", String(obj.size));
    if (!plain) return new Response(obj.body, { headers: h });
    // Store a copy at this location while streaming the other copy to the visitor.
    const [toClient, toCache] = obj.body.tee();
    ctx.waitUntil(cache.put(cacheKey, new Response(toCache, { headers: h })));
    h.set("X-Pack-Cache", "MISS");
    return new Response(toClient, { headers: h });
  },
};
