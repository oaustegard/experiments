// Page wiring. Build check first: if build.json says a newer build than this page's, reload once.
const BUILD = '2026-12-09-a';
const Q = new URLSearchParams(location.search);
const R = (typeof Relay !== 'undefined') ? Relay : { start() {}, log() {}, warn() {}, error() {} };   // relay.js blocked: no-op
R.start({ page: 'basil-webgpu', build: BUILD });

try {
  const j = await (await fetch(new URL('build.json', import.meta.url), { cache: 'no-store' })).json();
  if (j.build && j.build !== BUILD && !sessionStorage.getItem('reloaded-for-' + j.build)) {
    sessionStorage.setItem('reloaded-for-' + j.build, '1');
    R.log('stale build, reloading', { have: BUILD, want: j.build });
    location.reload(); await new Promise(() => {});
  }
} catch (e) { R.warn('build.json check failed', { e: String(e) }); }

import { PromptBuilder, BLOCK } from './prompt.js';
import { Engine, createSession } from './engine.js';
import { Stream, randomSeed } from './prng.js';
import { getFile, clearCache } from './model-cache.js';

const ORT_URL = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.min.mjs';
const $ = (id) => document.getElementById(id);
const ep = Q.get('ep') || 'webgpu';
const state = { engine: null, pb: null, abort: null, running: false, adapter: null };
const setErr = (e) => { const el = $('err'); el.hidden = !e; el.textContent = e ? String(e.message || e) : ''; if (e) R.error('error', { e: String(e && e.stack || e) }); };
const progress = (label) => (l, t) => { $('prog').hidden = false; $('prog').max = t || 1; $('prog').value = l; $('mstat').textContent = `${label}: ${(l / 1e6).toFixed(0)} / ${(t / 1e6).toFixed(0)} MB`; };

let ort = null;
async function loadOrt() {
  if (ort) return ort;
  const t = performance.now();
  ort = await import(ORT_URL);
  R.log('onnxruntime-web loaded', { ms: Math.round(performance.now() - t), version: ort.env.versions?.web, url: ORT_URL });
  return ort;
}

async function adapterInfo() {
  if (ep !== 'webgpu') return { ep, note: 'WASM execution provider (CPU)' };
  if (!navigator.gpu) throw new Error('WebGPU is not available in this browser (try ?ep=wasm for the slow CPU path).');
  const a = await navigator.gpu.requestAdapter();
  if (!a) throw new Error('No WebGPU adapter found.');
  const i = a.info || (a.requestAdapterInfo ? await a.requestAdapterInfo() : {});
  return { ep, vendor: i.vendor, architecture: i.architecture, device: i.device, description: i.description, features: [...a.features].includes('shader-f16') ? 'shader-f16' : '', maxBuffer: a.limits.maxBufferSize, maxStorageBinding: a.limits.maxStorageBufferBindingSize };
}

async function loadModel({ modelFile, dataFile, dataName, tokJson, tokCfg, label }) {
  setErr(null); $('run').disabled = true;
  const T0 = performance.now();
  const o = await loadOrt();
  state.adapter = await adapterInfo();
  const name = [state.adapter.vendor, state.adapter.architecture, state.adapter.description, state.adapter.device].filter(Boolean).join(' ') || state.adapter.note || state.adapter.ep;
  $('adapter').textContent = `adapter: ${name} (${ep})`;
  R.log('adapter', state.adapter);
  state.pb = new PromptBuilder(tokJson, tokCfg);
  R.log('tokenizer ready', { ids: state.pb.ids });
  const modelBytes = new Uint8Array(await modelFile.arrayBuffer());
  const dataUrl = URL.createObjectURL(dataFile);
  $('mstat').textContent = 'Creating the session (uploading weights)...';
  const session = await createSession(o, { ep, modelBytes, dataUrl, dataName, log: R.log });
  state.engine = new Engine(o, session);
  $('mstat').textContent = `Ready in ${((performance.now() - T0) / 1000).toFixed(1)} s (${label}).`;
  $('prog').hidden = true; $('run').disabled = false;
  R.log('model ready', { totalMs: Math.round(performance.now() - T0), label });
  window.basilReady = true;
}

async function loadFromUrl(base) {
  const b = base.replace(/\/+$/, '');
  const onnxName = Q.get('onnx') || 'basil1b_step_int4.onnx';
  const dataName = onnxName + '.data';
  const t = performance.now();
  const fetchJson = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.json(); };
  let tokJson = null, tokBase = null;
  const cands = Q.get('tok') ? [Q.get('tok')] : [`${b}/tokenizer.json`, `${b}/tokenizer/tokenizer.json`, `${b}/hf/tokenizer/tokenizer.json`];
  for (const u of cands) { try { tokJson = await fetchJson(u); tokBase = u; break; } catch (e) { /* next */ } }
  if (!tokJson) throw new Error('tokenizer.json not found under ' + b + ' (tried ' + cands.join(', ') + '); pass ?tok=<url>');
  let tokCfg = {}; try { tokCfg = await fetchJson(tokBase.replace(/tokenizer\.json$/, 'tokenizer_config.json')); } catch (e) { /* optional */ }
  const m = await getFile(`${b}/${onnxName}`, progress('graph'));
  const d = await getFile(`${b}/${dataName}`, progress('weights'));
  R.log('files', { graphBytes: m.bytes, dataBytes: d.bytes, cached: d.cached, ms: Math.round(performance.now() - t) });
  await loadModel({ modelFile: m.file, dataFile: d.file, dataName, tokJson, tokCfg, label: d.cached ? 'from cache' : 'downloaded' });
}

async function loadFromPicker() {
  const fs = [...$('pick').files];
  const onnx = fs.find((f) => f.name.endsWith('.onnx')), data = fs.find((f) => f.name.endsWith('.data'));
  const tok = fs.find((f) => f.name === 'tokenizer.json'), cfg = fs.find((f) => f.name === 'tokenizer_config.json');
  if (!onnx || !data || !tok) throw new Error('Pick the .onnx, its .onnx.data and tokenizer.json (and optionally tokenizer_config.json).');
  await loadModel({ modelFile: onnx, dataFile: data, dataName: data.name, tokJson: JSON.parse(await tok.text()), tokCfg: cfg ? JSON.parse(await cfg.text()) : {}, label: 'local files' });
}

// One run. Returns a summary; the Run button and the test harness both go through here.
async function run(opts = {}) {
  if (!state.engine) throw new Error('model not loaded');
  const o = { prompt: $('prompt').value, think: $('think').checked, maxNew: +$('maxnew').value, mode: $('mode').value, threshold: +$('th').value, seed: Q.has('seed') ? +Q.get('seed') : randomSeed(), trace: false, ...opts };
  const { pb, engine } = state;
  const ids = pb.build(o.prompt, o.think);
  const rng = new Stream(o.seed);
  const trace = o.trace ? [] : undefined;
  $('seedn').textContent = `noise seed ${o.seed >>> 0}`;
  $('out').textContent = ''; $('live').hidden = true; setErr(null);
  state.abort = new AbortController(); state.running = true; $('run').disabled = true; $('stop').disabled = false;
  R.log('run start', { promptTokens: ids.length, think: o.think, maxNew: o.maxNew, mode: o.mode, threshold: o.threshold, seed: o.seed >>> 0 });
  const t0 = performance.now(); let committedText = '', done = [];
  const stat = (passes, tokens) => {
    const s = (performance.now() - t0) / 1000;
    $('s-pass').textContent = passes; $('s-pps').textContent = (passes / s).toFixed(2); $('s-mpp').textContent = (1000 * s / Math.max(passes, 1)).toFixed(0);
    $('s-tps').textContent = (tokens / s).toFixed(2);
  };
  try {
    const r = await engine.generate({
      prompt: ids, maxNew: o.maxNew, stopId: pb.ids.im_end, padId: pb.ids.pad, rng, mode: o.mode, threshold: o.threshold, signal: state.abort.signal, trace,
      onPass: ({ xt, frozen, lo, pass, committed, nValid }) => {
        // live block: committed positions as text, uncommitted as dots
        const cells = xt.map((t, i) => (frozen[i] ? pb.decode([t]) : '·'));
        $('live').hidden = false; $('live').textContent = cells.join('');
        stat(pass, done.length + committed);
      },
      onBlock: ({ b, tokens, ms, passes }) => {
        done = done.concat(tokens);
        const cut = done.indexOf(pb.ids.im_end);
        committedText = pb.decode(cut >= 0 ? done.slice(0, cut) : done);
        $('out').textContent = committedText; $('live').hidden = true;
        R.log('block', { b, passes, ms: Math.round(ms), msPerPass: Math.round(ms / passes) });
      },
    });
    const text = pb.decode(r.generated);
    $('out').textContent = text; $('live').hidden = true;
    stat(r.passes + r.extendPasses, r.generated.length);
    R.log('run done', { tokens: r.generated.length, passes: r.passes, extendPasses: r.extendPasses, ms: Math.round(r.ms), aborted: !!r.aborted });
    return { text, tokens: r.generated, passes: r.passes, extendPasses: r.extendPasses, ms: r.ms, seed: o.seed >>> 0, promptIds: ids, trace, aborted: !!r.aborted };
  } catch (e) { setErr(e); throw e; }
  finally { state.running = false; $('run').disabled = false; $('stop').disabled = true; }
}

$('mode').onchange = () => { const t = $('mode').value === 'thresh'; $('thwrap').hidden = !t; $('thnote').hidden = !t; };
if (Q.get('mode')) { $('mode').value = Q.get('mode'); $('mode').onchange(); }
if (Q.get('th')) $('th').value = Q.get('th');
$('run').onclick = () => run().catch(() => {});
$('stop').onclick = () => state.abort?.abort();
$('load').onclick = () => loadFromPicker().catch(setErr);
$('clear').onclick = async () => { await clearCache(); $('mstat').textContent = 'Cache cleared.'; R.log('cache cleared'); };
window.basil = { run, ready: () => !!window.basilReady, ep, build: BUILD };

if (Q.get('model')) {
  $('msrc').textContent = 'Model: ' + Q.get('model');
  loadFromUrl(Q.get('model')).catch((e) => { setErr(e); window.basilError = String(e && e.stack || e); });
}
