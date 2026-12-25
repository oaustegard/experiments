// Fetch model files with progress and keep them in OPFS (Cache API fallback is not needed: OPFS
// writes stream to disk, so a 700 MB file never sits in JS memory). A file counts as cached only
// when its ".ok" marker, written last, holds the expected size.
const DIR = 'basil-webgpu-v1';
const key = (url) => { let h = 5381; for (const c of url) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(16) + '-' + url.split('/').pop().replace(/[^\w.\-]/g, '_'); };

async function dir() { return (await navigator.storage.getDirectory()).getDirectoryHandle(DIR, { create: true }); }

// Returns {file: File, cached: bool, bytes}. onProgress(loaded, total).
export async function getFile(url, onProgress = () => {}, useCache = true) {
  let d = null;
  try { if (useCache) d = await dir(); } catch (e) { d = null; }
  const name = key(url);
  if (d) {
    try {
      const ok = await (await d.getFileHandle(name + '.ok')).getFile();
      const f = await (await d.getFileHandle(name)).getFile();
      if (Number(await ok.text()) === f.size && f.size > 0) { onProgress(f.size, f.size); return { file: f, cached: true, bytes: f.size }; }
    } catch (e) { /* not cached */ }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  let loaded = 0, w = null; const parts = [];
  // Skip OPFS when the origin's storage quota cannot hold the file (private windows, headless profiles): hold it in memory.
  if (d && total) { try { const { quota, usage } = await navigator.storage.estimate(); if (quota - usage < total * 1.05) { console.warn(`storage quota too small for ${name} (${quota - usage} free < ${total}): not caching`); d = null; } } catch (e) { /* unknown: try */ } }
  if (d) { try { w = await (await d.getFileHandle(name, { create: true })).createWritable(); } catch (e) { w = null; } }
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (w) {
      try { await w.write(value); }
      catch (e) {   // e.g. QuotaExceededError: drop the partial file and download again without caching
        console.warn('OPFS write failed, downloading without cache:', String(e));
        try { await w.abort(); await d.removeEntry(name); } catch (e2) { /* ignore */ }
        try { await reader.cancel(); } catch (e2) { /* ignore */ }
        return getFile(url, onProgress, false);
      }
    } else parts.push(value);
    loaded += value.length; onProgress(loaded, total || loaded);
  }
  if (w) {
    await w.close();
    const f = await (await d.getFileHandle(name)).getFile();
    const okw = await (await d.getFileHandle(name + '.ok', { create: true })).createWritable();
    await okw.write(String(f.size)); await okw.close();
    return { file: f, cached: false, bytes: f.size };
  }
  const f = new File(parts, name);   // no OPFS (private mode?): held in memory for this page load
  return { file: f, cached: false, bytes: f.size };
}

export async function clearCache() { try { await (await navigator.storage.getDirectory()).removeEntry(DIR, { recursive: true }); } catch (e) { if (e.name !== 'NotFoundError') throw e; /* nothing cached */ } }
