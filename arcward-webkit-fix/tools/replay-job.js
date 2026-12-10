const t0 = performance.now();
const ev = JSON.parse(new TextDecoder().decode(ctx.inputs.trace));
const R = { env: {}, adapter: {}, shaders: [], pipelines: [], textures: [], other: [], uncaptured: [], lost: null, timings: {} };
const g = globalThis;
R.env = { ua: navigator.userAgent, crossOriginIsolated: g.crossOriginIsolated, SharedArrayBuffer: typeof g.SharedArrayBuffer, OffscreenCanvas: typeof g.OffscreenCanvas,
  Float16Array: typeof g.Float16Array, waitAsync: typeof Atomics.waitAsync, gpu: !!navigator.gpu,
  wgslLanguageFeatures: navigator.gpu?.wgslLanguageFeatures ? [...navigator.gpu.wgslLanguageFeatures] : null,
  preferredFormat: navigator.gpu?.getPreferredCanvasFormat?.() };
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
if (!adapter) return { ...R, fatal: 'no adapter' };
R.adapter = { info: adapter.info ? { vendor: adapter.info.vendor, architecture: adapter.info.architecture, description: adapter.info.description } : null, features: [...adapter.features], limits: {} };
for (const k in adapter.limits) R.adapter.limits[k] = adapter.limits[k];
const rd = ev.find(e => e.kind === 'requestDevice').desc;
const req = rd.requiredFeatures.filter(f => adapter.features.has(f));
R.adapter.requested = req;
const device = await adapter.requestDevice({ requiredFeatures: req, label: 'arcward-replay' });
let cur = 'init';
device.addEventListener('uncapturederror', e => { if (R.uncaptured.length < 200) R.uncaptured.push(cur + ' :: ' + e.error.message.slice(0, 600)); });
device.lost.then(i => { R.lost = { at: cur, reason: i.reason, message: i.message }; });
const scope = async (label, fn) => {
  device.pushErrorScope('out-of-memory'); device.pushErrorScope('internal'); device.pushErrorScope('validation');
  let val, thrown = null; const s = performance.now();
  try { val = await fn(); } catch (e) { thrown = String(e && e.message || e).slice(0, 1500); }
  const v = await device.popErrorScope(), i = await device.popErrorScope(), o = await device.popErrorScope();
  const errs = [v, i, o].filter(Boolean).map(e => e.constructor.name + ': ' + e.message.slice(0, 1500));
  if (thrown) errs.push('threw: ' + thrown);
  return { val, errs, ms: +(performance.now() - s).toFixed(1) };
};
// canvas path the render worker uses
const cfg = ev.find(e => e.kind === 'configure');
{
  const r = await scope('canvas', async () => { const oc = new OffscreenCanvas(64, 64); const c = oc.getContext('webgpu'); if (!c) throw new Error('OffscreenCanvas.getContext("webgpu") returned null');
    c.configure({ device, format: cfg.desc.format, alphaMode: cfg.desc.alphaMode, usage: cfg.desc.usage }); const t = c.getCurrentTexture(); return t.format; });
  R.other.push({ what: 'offscreen-canvas-configure', format: cfg.desc.format, ...r });
}
const map = new Map();
const resolve = (v) => { if (v == null || typeof v !== 'object') return v; if (Array.isArray(v)) return v.map(resolve);
  if ('$ref' in v) { if (!map.has(v.$ref)) throw new Error('missing ref ' + v.$ref); return map.get(v.$ref); }
  const o = {}; for (const k in v) { if (k === 'device') continue; o[k] = resolve(v[k]); } return o; };
const N = ev.length; let i = 0;
for (const e of ev) {
  i++; if (i % 20 === 0) ctx.progress(i / N, `${i}/${N} ${e.kind}`);
  if (R.lost) break;
  try {
    if (e.kind === 'shader') {
      cur = 'shader ' + e.label;
      if (/enable f16;/.test(e.code) && !device.features.has('shader-f16')) { R.shaders.push({ label: e.label, skipped: 'no shader-f16' }); continue; }
      const r = await scope(cur, async () => { const m = device.createShaderModule({ label: e.label, code: e.code }); map.set(e.id, m);
        const ci = await m.getCompilationInfo(); return ci.messages.filter(x => x.type !== 'info').map(x => { const ln = e.code.split('\n')[x.lineNum - 1] || ''; return `${x.type} L${x.lineNum}:${x.linePos} ${x.message} | ${ln.trim().slice(0, 160)}`; }); });
      R.shaders.push({ label: e.label, f16: /enable f16;/.test(e.code), msgs: r.val, errs: r.errs, ms: r.ms });
    } else if (e.kind === 'bgl' || e.kind === 'pl' || e.kind === 'smp') {
      cur = e.kind + ' ' + (e.desc && e.desc.label);
      const fn = { bgl: 'createBindGroupLayout', pl: 'createPipelineLayout', smp: 'createSampler' }[e.kind];
      const r = await scope(cur, async () => { const o = device[fn](resolve(e.desc)); if (e.id) map.set(e.id, o); return 1; });
      if (r.errs.length) R.other.push({ what: cur, errs: r.errs });
    } else if (e.kind === 'rp' || e.kind === 'cp') {
      cur = e.kind + ' ' + (e.desc && e.desc.label);
      let d; try { d = resolve(e.desc); } catch (x) { R.pipelines.push({ label: e.desc.label, kind: e.kind, skipped: String(x) }); continue; }
      const r = await scope(cur, async () => { const p = await (e.kind === 'rp' ? device.createRenderPipelineAsync(d) : device.createComputePipelineAsync(d)); if (e.id) map.set(e.id, p); return 1; });
      R.pipelines.push({ label: e.desc.label, kind: e.kind, errs: r.errs, ms: r.ms });
    } else if (e.kind === 'tex') {
      cur = 'tex ' + e.desc.label;
      if (/^bc|^etc2|^astc/.test(e.desc.format) && !device.features.has('texture-compression-' + e.desc.format.split(/[0-9-]/)[0])) { R.textures.push({ label: e.desc.label, format: e.desc.format, skipped: 'feature absent (app gates this)' }); continue; }
      const r = await scope(cur, async () => { const t = device.createTexture(resolve(e.desc)); t.destroy(); return 1; });
      if (r.errs.length) R.textures.push({ label: e.desc.label, format: e.desc.format, usage: e.desc.usage, size: e.desc.size, errs: r.errs });
    }
  } catch (x) { R.other.push({ what: 'harness ' + e.kind + ' ' + (e.label || e.desc?.label), err: String(x) }); }
}
await device.queue.onSubmittedWorkDone();
R.timings.totalMs = +(performance.now() - t0).toFixed(0);
const bad = { shaders: R.shaders.filter(s => (s.errs && s.errs.length) || (s.msgs && s.msgs.some(m => m.startsWith('error')))), pipelines: R.pipelines.filter(p => p.skipped || (p.errs && p.errs.length)) };
R.summary = { shaders: R.shaders.length, badShaders: bad.shaders.length, pipelines: R.pipelines.length, badPipelines: bad.pipelines.length, badTextures: R.textures.filter(t => t.errs).length, uncaptured: R.uncaptured.length, lost: R.lost,
  slowestPipelines: [...R.pipelines].filter(p => p.ms).sort((a, b) => b.ms - a.ms).slice(0, 8).map(p => `${p.label} ${p.ms}ms`) };
ctx.log(JSON.stringify(R.summary));
return R;
