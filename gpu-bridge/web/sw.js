// Service worker for the GPU Bridge page. A job loads its modules and data from cdn.jsdelivr.net/gh/<owner>/<repo>@<ref>/<path>,
// and for some minutes after a push jsDelivr answers 403 for some of those files: that hit 54 of the first 906 jobs and
// lost 20 of them. When jsDelivr fails, this answers the same request with the same file from raw.githubusercontent.com, which
// has a commit as soon as it is pushed. The page starts its job worker after this has taken control, so requests made
// inside the worker, `import` and nested imports included, come through here too. The URL a job sees does not change.
"use strict";
// raw.githubusercontent.com serves everything as text/plain with nosniff, which a browser refuses as a module.
const TYPES = { js: "text/javascript", mjs: "text/javascript", json: "application/json", wasm: "application/wasm", css: "text/css", html: "text/html",
  wgsl: "text/plain", txt: "text/plain", md: "text/plain", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg" };
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// A page loaded with a forced reload starts without a service worker; it asks to be taken over.
self.addEventListener("message", (e) => { if (e.data && e.data.t === "claim") e.waitUntil(self.clients.claim()); });

async function tell(m) { for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage(m); }
async function serve(href, owner, repo, ref, path) {
  let first = null, err = null;
  try {
    first = await fetch(href, { mode: "cors", credentials: "omit" });
    if (first.ok) return first;
  } catch (e) { err = e; }
  const why = first ? "HTTP " + first.status : String((err && err.message) || err);
  let second = null;
  try { second = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${path}`, { mode: "cors", credentials: "omit" }); } catch {}
  if (second && second.ok) {
    await tell({ t: "mirror", s: `jsDelivr failed (${why}); served from raw.githubusercontent.com: ${owner}/${repo}@${ref}/${path}` });
    return new Response(second.body, { headers: { "Content-Type": TYPES[path.split(".").pop().toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" } });
  }
  if (first) return first;   // both failed: the job sees jsDelivr's own answer, as it would without this file
  throw err;
}
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  // The page's worker asks for this to learn whether its requests come through here (Safari may not do it).
  if (u.origin === self.location.origin && u.pathname.endsWith("/__mirror_ping")) return e.respondWith(new Response("gpu-bridge-mirror"));
  if (r.method !== "GET" || u.hostname !== "cdn.jsdelivr.net" || r.headers.has("range")) return;
  const m = /^\/gh\/([^/@]+)\/([^/@]+)@([^/]+)\/(.+)$/.exec(u.pathname);
  if (m) e.respondWith(serve(u.href, m[1], m[2], m[3], m[4]));
});
