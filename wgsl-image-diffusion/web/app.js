import { ImageDiffusion, Viewer, gaussian } from "./diffusion.js";
import { createUpsampler } from "./sr/upsampler.js";
import { loadIndex, weights, demoClass, count as tagCount, parseTags, formatTags } from "./tags/picker.js";
import { mountPicker } from "./tags/picker_ui.js";

const $ = (id) => document.getElementById(id);
const canvas = $("c"), ov = $("ov"), status = $("status"), bar = $("bar").firstElementChild;
const S = 64, HI = 256;
const SRC = '<a href="https://github.com/oaustegard/experiments/tree/main/wgsl-image-diffusion">Source</a>';
const TAIL = "It draws 64×64 pictures; a small second network enlarges each to 256×256. ";
const MODELS = {
  animals: { dir: "./model", student: "./model-student", title: "Animal Diffusion", label: "Animal", what: "animal",
    sub: "A 23M-parameter diffusion model with self-attention, in hand-written WGSL, running on your GPU. " +
      'It was trained on the 15,803 close-up animal-face photos of <a href="https://github.com/clovaai/stargan-v2#animal-faces-hq-dataset-afhq">AFHQv2</a> ' +
      "(cats, dogs, and wild animals such as lions, tigers, foxes and wolves). " },
  words: { dir: "./model-tags", title: "Animal Diffusion from words (experimental)", label: "Animal", what: "animal",
    sub: "The animal model, fine-tuned in a browser tab (WebGPU, on a laptop) to take words instead of three classes: every " +
      "training photo was tagged (species, breed, colour, pattern, background), and you build a prompt only from those " +
      "tags, each offered with the number of photos that carry it. At 64×64 it follows species, fur colour and " +
      "background, and some dog breeds; eyes, mouths and most breeds it did not learn, so they are not offered. " },
  faces: { dir: "./model-faces", title: "Face Diffusion", label: "Face", what: "kind of face",
    sub: "The same 23M-parameter diffusion model with self-attention, in hand-written WGSL, running on your GPU, " +
      'trained on the 162,770 aligned celebrity photos of <a href="https://mmlab.ie.cuhk.edu.hk/projects/CelebA.html">CelebA</a>. ' +
      "Its four classes come from two of the dataset's annotated labels, male or female and smiling or not. " },
};
const q0 = new URLSearchParams(location.search);
const MK = Object.hasOwn(MODELS, q0.get("m")) ? q0.get("m") : "animals";
const M = MODELS[MK];

// Weights are too big for the Pages bundle; they live on R2, served through the model-packs Worker
// (sparseup-v2/pack/worker/), since the bucket's r2.dev address is rate-limited. Manifests stay next to the page.
const WEIGHTS_BASE = "https://model-packs.austegard.workers.dev/models/wgsl-image-diffusion";
const log = (msg, attrs) => { if (window.Relay) Relay.log(msg, attrs); };
// teacher: the diffusion model; student: distilled from it to sample in 1, 2 or 4 steps with guidance built in
let net = "teacher", kSteps = 2, models = {}, studentOk = false;
let model, viewer, device, names, running = false, cancel = false, autoTimer = null;
// Upsampler: a small conv net that turns the 64x64 result into 256x256. up: its runner (null until loaded);
// upFresh: its output matches the picture in model.dBuf; size: what the stage shows (64 or 256).
let up = null, upFresh = false, size = 256;
// Tag prompt picker: tagIx is the loaded index (null when the picker is off), tagRows the chosen tags. The real tag
// model (manifest "tags": true, more than 3 classes) takes them as class weights; ?tagsdemo=1 maps species to the
// 3-class model instead.
let tagIx = null, tagRows = [], tagReal = false;
let cls = 0, seed = (Math.random() * 1e9) | 0, shown = false, shownSeed = seed;   // shownSeed: of the picture on the stage
// Picture mode: start from a picture (src) instead of pure noise. mask marks the pixels to regenerate.
let mode = "noise", tool = "paint", hasPicture = false, editing = false;
const src = document.createElement("canvas"), mask = document.createElement("canvas");
src.width = src.height = mask.width = mask.height = S;
const sctx = src.getContext("2d", { willReadFrequently: true }), mctx = mask.getContext("2d", { willReadFrequently: true });
const octx = ov.getContext("2d");
ov.width = ov.height = S;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const r = canvas.getBoundingClientRect();
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  draw();
}

// Draw only inside requestAnimationFrame (Safari on iOS presents unreliably from other callbacks);
// draw() just asks for the next frame.
let frameQueued = false;
function draw() {
  if (!viewer || !shown || frameQueued) return;
  frameQueued = true;
  requestAnimationFrame(() => {
    frameQueued = false;
    if (showsHi()) viewer.draw(up.out.buf, HI, HI, canvas.width / HI, $("smooth").checked);
    else viewer.draw(model.dBuf, S, S, canvas.width / S, $("smooth").checked);
  });
}

// The picture being edited, with the mask tinted over it, drawn on a 2D canvas over the WebGPU one.
function showPicture(on) {
  editing = on && mode === "picture" && hasPicture;
  ov.style.display = editing ? "block" : "none";
  if (!editing) return;
  octx.clearRect(0, 0, S, S);
  octx.drawImage(src, 0, 0);
  const tint = document.createElement("canvas");
  tint.width = tint.height = S;
  const t = tint.getContext("2d");
  t.fillStyle = "#ff2fd0"; t.fillRect(0, 0, S, S);
  t.globalCompositeOperation = "destination-in"; t.drawImage(mask, 0, 0);
  octx.globalAlpha = 0.5; octx.drawImage(tint, 0, 0); octx.globalAlpha = 1;
}

function setMode(m) {
  mode = m;
  for (const b of $("mode").children) b.setAttribute("aria-pressed", b.dataset.v === m);
  $("picRows").hidden = m !== "picture";
  $("go").textContent = m === "picture" ? "Transform" : "Generate";
  showPicture(true);
}

function setTool(t) {
  tool = t;
  for (const b of $("tool").children) b.setAttribute("aria-pressed", b.dataset.v === t);
}

function setCls(v) {
  cls = v;
  for (const x of $("cls").children) x.setAttribute("aria-pressed", +x.dataset.v === v);
}

// cls as the sampler takes it: an index, or weights over the classes when blending
function classArg() {
  if (tagIx) return tagReal ? weights(tagIx, tagRows) : demoClass(tagIx, tagRows);
  const b = +$("blend").value, a = +$("blendAmt").value;
  if (b < 0 || b === cls || a === 0) return cls;
  const w = new Array(names.length + 1).fill(0);
  w[cls] = 1 - a; w[b] = a;
  return w;
}

function label() {
  if (tagIx) return tagRows.length ? tagRows.map((r) => tagIx.names[r]).join(", ") : "any animal";
  const b = +$("blend").value, a = +$("blendAmt").value;
  return b < 0 || b === cls || a === 0 ? names[cls] : `${names[cls]} + ${Math.round(a * 100)}% ${names[b]}`;
}

const showsHi = () => !!up && upFresh && size === HI;

// The picture on the stage (hi: the 256x256 one) as ImageData.
async function pixels(hi = false) {
  const n = hi ? HI : S;
  const d = hi ? await up.read(up.out.buf, 3 * n * n) : await model.read(model.dBuf, 3 * n * n);
  const img = new ImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    for (let k = 0; k < 3; k++) img.data[4 * i + k] = Math.round(Math.min(1, Math.max(0, (d[k * n * n + i] + 1) / 2)) * 255);
    img.data[4 * i + 3] = 255;
  }
  return img;
}

function loadPicture(drawFn) {
  sctx.clearRect(0, 0, S, S);
  drawFn(sctx);
  mctx.clearRect(0, 0, S, S);
  hasPicture = true;
  setMode("picture");
}

async function useResult() {
  if (!shown) return;
  const img = await pixels();
  loadPicture((c) => c.putImageData(img, 0, 0));
}

function upload(file) {
  const im = new Image();
  im.onload = () => {
    const s = Math.min(im.width, im.height);        // centre square crop
    loadPicture((c) => { c.imageSmoothingQuality = "high"; c.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, S, S); });
    URL.revokeObjectURL(im.src);
    status.textContent = "Picture loaded: pick a strength and press Transform";
  };
  im.onerror = () => { URL.revokeObjectURL(im.src); status.textContent = "Could not read that file as a picture"; };
  im.src = URL.createObjectURL(file);
}

function blankPicture() {
  loadPicture((c) => { c.fillStyle = "#7f7f7f"; c.fillRect(0, 0, S, S); });
  setTool("paint");
  status.textContent = "Sketch shapes and colours, then press Transform";
}

// image and mask as the sampler wants them: 3 x S x S in [-1, 1], and S x S with 1 = regenerate
function pictureArrays() {
  const p = sctx.getImageData(0, 0, S, S).data, m = mctx.getImageData(0, 0, S, S).data;
  const init = new Float32Array(3 * S * S), mk = new Float32Array(S * S);
  let any = false;
  for (let i = 0; i < S * S; i++) {
    for (let k = 0; k < 3; k++) init[k * S * S + i] = p[4 * i + k] / 127.5 - 1;
    mk[i] = m[4 * i + 3] > 127 ? 1 : 0;
    any ||= mk[i] > 0;
  }
  return { init, mask: any ? mk : null };
}

// painting on the stage: colour onto the picture, or the mask
let drawing = false, last = null;
function stroke(e) {
  const r = ov.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * S, y = ((e.clientY - r.top) / r.height) * S;
  const ctx = tool === "mask" ? mctx : sctx;
  const rad = +$("brush").value / 2;
  ctx.fillStyle = tool === "mask" ? "#fff" : $("color").value;
  const pts = last ? Math.max(1, Math.ceil(Math.hypot(x - last[0], y - last[1]) / Math.max(0.5, rad / 2))) : 1;
  for (let k = 1; k <= pts; k++) {
    const px = last ? last[0] + ((x - last[0]) * k) / pts : x, py = last ? last[1] + ((y - last[1]) * k) / pts : y;
    ctx.beginPath(); ctx.arc(px, py, rad, 0, 2 * Math.PI); ctx.fill();
  }
  last = [x, y];
  showPicture(true);
}

async function addToHistory(rec) {
  const c = document.createElement("canvas");
  c.width = S; c.height = S;
  c.getContext("2d").putImageData(await pixels(), 0, 0);
  c.title = `${rec.label} · seed ${rec.seed} · ${rec.steps} steps · guidance ${rec.cfg} — click to edit this one`;
  c.addEventListener("click", () => { if (!running) loadPicture((x) => x.drawImage(c, 0, 0)); });
  const h = $("hist");
  h.prepend(c);
  while (h.children.length > 48) h.lastChild.remove();
}

async function generate() {
  if (running) { cancel = true; return; }
  clearTimeout(autoTimer);
  const picture = mode === "picture";
  if (picture && !hasPicture) { status.textContent = "Upload a photo, start a sketch, or use the current result first"; return; }
  running = true; cancel = false;
  $("go").textContent = "Stop";
  const stu = net === "student";
  const steps = stu ? kSteps : +$("steps").value, cfg = stu ? 1 : +$("cfg").value, strength = +$("strength").value;
  const rec = { label: label() + (stu ? " · student" : ""), seed, steps, cfg };
  const opts = { cls: classArg(), H: S, W: S, steps, cfg, seed };
  shownSeed = seed;
  if (tagIx) log("prompt", { tags: tagRows.map((r) => tagIx.names[r]), count: tagCount(tagIx, tagRows), demo: !tagReal });
  if (picture) Object.assign(opts, pictureArrays(), { strength });
  showPicture(false);
  upFresh = false;
  const t0 = performance.now();
  try {
    const done = await model.sample({ ...opts,
      onStep: async (i, t, n) => {
        shown = true;
        draw();                   // shows that step's estimate of the clean image
        bar.style.width = `${(100 * (i + 1)) / n}%`;
        const per = (performance.now() - t0) / (i + 1);
        status.textContent = `${rec.label} · step ${i + 1}/${n} · ${per.toFixed(0)} ms/step`;
      },
      shouldStop: () => cancel });
    await device.queue.onSubmittedWorkDone();
    draw();
    const ms = performance.now() - t0;
    log("sample", { net, steps, cfg, ms: Math.round(ms * 10) / 10, picture, done });
    if (done) await upscale();
    if (done) {
      status.textContent = `${rec.label} · ${(ms / 1000).toFixed(2)} s · seed ${seed}` + (picture ? ` · strength ${strength}` : "");
      await addToHistory(rec);
    } else status.textContent = "Stopped";
  } catch (e) {
    status.textContent = `Error: ${e.message}`;
    console.error(e);
    if (window.Relay) Relay.error(`sample: ${e.message}`, { net });
  }
  running = false;
  $("go").textContent = mode === "picture" ? "Transform" : "Generate";
  seed = (Math.random() * 1e9) | 0;
  if ($("auto").checked && !cancel) autoTimer = setTimeout(() => {
    if (!$("auto").checked) return;
    if (mode === "noise" && !tagIx) setCls((Math.random() * names.length) | 0);
    generate();
  }, 1200);
}

// Live: the student redrawn every frame while its noise and class drift, so one animal morphs into the next.
// The noise moves along a great circle between random keyframes (slerp keeps it the norm of real noise), and the
// class weights ease from one class to the next, one keyframe every LIVE_PERIOD ms. A class button pressed while
// live becomes the next target.
const LIVE_PERIOD = 4000;
let live = false, liveNext = null;

function slerpInto(out, a, b, t) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const th = Math.acos(Math.max(-1, Math.min(1, dot / Math.sqrt(na * nb)))), s = Math.sin(th);
  const wa = s < 1e-6 ? 1 - t : Math.sin((1 - t) * th) / s, wb = s < 1e-6 ? t : Math.sin(t * th) / s;
  for (let i = 0; i < a.length; i++) out[i] = wa * a[i] + wb * b[i];
}

// Keep the address shareable: ?auto=1 and ?live=1 follow the Auto-generate box and the Live button.
function setQ(k, v) {
  const u = new URL(location.href);
  if (v === null) u.searchParams.delete(k); else u.searchParams.set(k, v);
  history.replaceState(null, "", u);
}

async function toggleLive() {
  if (live) { live = false; return; }
  if (running || !studentOk) return;
  clearTimeout(autoTimer); $("auto").checked = false; setQ("auto", null);
  if (net !== "student") await setNet("student");
  setMode("noise");
  live = true; running = true; liveNext = null;
  setQ("live", "1");
  $("live").textContent = "Stop live"; $("live").setAttribute("aria-pressed", true); $("go").disabled = true;
  const n = 3 * S * S, noise = new Float32Array(n);
  const pick = (c) => {
    if (liveNext !== null) { const v = liveNext; liveNext = null; return v; }
    const r = (Math.random() * (names.length - 1)) | 0;
    return r >= c ? r + 1 : r;
  };
  const key = (c) => ({ c, eps: gaussian(n, (Math.random() * 1e9) | 0) });
  let A = key(cls), B = key(pick(cls)), t0 = performance.now(), tf = t0, frames = 0, total = 0;
  const tStart = t0;
  try {
    while (live) {
      if (document.hidden) { const h = performance.now(); await new Promise((r) => setTimeout(r, 250)); t0 += performance.now() - h; continue; }
      let u = (performance.now() - t0) / LIVE_PERIOD;
      if (u >= 1) { A = B; B = key(pick(A.c)); t0 += LIVE_PERIOD; u = Math.min(1, (performance.now() - t0) / LIVE_PERIOD); }
      slerpInto(noise, A.eps, B.eps, u);
      const e = u * u * (3 - 2 * u), w = new Array(names.length + 1).fill(0);
      w[A.c] += 1 - e; w[B.c] += e;
      setCls(e < 0.5 ? A.c : B.c);
      upFresh = false;
      await model.sample({ cls: w, H: S, W: S, steps: kSteps, cfg: 1, noise });
      if (size === HI && up) await upscale(true);
      else await device.queue.onSubmittedWorkDone();
      shown = true; draw();
      frames++; total++;
      const now = performance.now();
      if (now - tf > 500) {
        status.textContent = `Live · ${names[A.c]} → ${names[B.c]} · ${kSteps} step${kSteps > 1 ? "s" : ""} · ${(frames * 1000 / (now - tf)).toFixed(0)} frames/s`;
        frames = 0; tf = now;
      }
    }
    const sec = (performance.now() - tStart) / 1000;
    log("live", { steps: kSteps, size, frames: total, fps: Math.round(total / sec * 10) / 10 });
    status.textContent = "Stopped live";
  } catch (err) {
    status.textContent = `Error: ${err.message}`;
    if (window.Relay) Relay.error(`live: ${err.message}`, { steps: kSteps, size });
  }
  live = false; running = false;
  setQ("live", null);
  $("live").textContent = "Live"; $("live").setAttribute("aria-pressed", false); $("go").disabled = false;
}

async function save() {
  if (!shown) return;
  const hi = showsHi(), n = hi ? HI : S;
  const c = document.createElement("canvas");
  c.width = n; c.height = n;
  c.getContext("2d").putImageData(await pixels(hi), 0, 0);
  const a = document.createElement("a");
  a.download = `${tagIx ? (tagRows.map((r) => tagIx.names[r]).join("-") || "any").replace(/ /g, "_") : names[cls]}-${shownSeed}${hi ? "-256" : ""}.png`;
  a.href = c.toDataURL("image/png");
  a.click();
}

// Run the upsampler on the picture in model.dBuf (3 x 64 x 64, [-1, 1]); the result is up.out.buf.
async function upscale(quiet = false) {
  if (!up) return;
  const t0 = performance.now();
  try {
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(model.dBuf, 0, up.X, 0, 3 * S * S * 4);
    device.queue.submit([enc.finish()]);
    up.recordForward();
    await up.flush();
    await device.queue.onSubmittedWorkDone();
    upFresh = true;
    if (!quiet) log("upscale", { ms: Math.round((performance.now() - t0) * 10) / 10 });
    draw();
  } catch (e) {
    upFresh = false;
    log("upscale failed", { error: e.message });
    if (window.Relay) Relay.error(`upscale: ${e.message}`);
  }
}

function setSize(v) {
  size = v === 64 ? 64 : HI;
  if (up) setQ("size", size === 64 ? "64" : null);   // ?size=64 opens at 64x64; 256 is the default
  for (const b of $("size").children) b.setAttribute("aria-pressed", +b.dataset.v === size);
  draw();
}

// Fetch the upsampler weights from R2, check the parameter count, and switch the stage to 256.
async function loadUpsampler() {
  const t0 = performance.now();
  try {
    const base = `${WEIGHTS_BASE}/upsampler`;
    const [meta, buf] = await Promise.all([fetch(`${base}/upsampler.json`).then((r) => r.json()),
      fetch(`${base}/weights.bin`).then((r) => { if (!r.ok) throw new Error(`weights ${r.status}`); return r.arrayBuffer(); })]);
    const tr = await createUpsampler(device, { N: 1, train: false });
    if (buf.byteLength !== 4 * tr.nParams || meta.n_params !== tr.nParams)
      throw new Error(`upsampler has ${buf.byteLength / 4} weights (file says ${meta.n_params}), the page expects ${tr.nParams}`);
    tr.setParams(new Float32Array(buf), { ema: false });
    up = tr;
    log("upsampler loaded", { bytes: buf.byteLength, ms: Math.round(performance.now() - t0) });
    for (const b of $("size").children) b.disabled = false;
    setSize(q0.get("size") === "64" ? 64 : HI);
    if (shown && !running) await upscale();
  } catch (e) {
    $("size").title = "The enlarger could not load";
    log("upsampler load failed", { error: e.message });
    if (window.Relay) Relay.error(`upsampler: ${e.message}`);
  }
}

async function loadNet(which) {
  if (!models[which]) {
    status.textContent = which === "student" ? "Loading student (46 MB)…" : "Loading model (46 MB)…";
    const dir = which === "student" ? M.student : M.dir;
    const t0 = performance.now();
    models[which] = await ImageDiffusion.create(device, dir, {}, `${WEIGHTS_BASE}/${dir.replace('./', '')}`);
    log("loaded", { net: which, ms: Math.round(performance.now() - t0) });
  }
  return models[which];
}

async function setNet(which) {
  if (which === "student" && !studentOk) which = "teacher";
  if (running) return;
  let next;
  running = true; $("go").disabled = true;      // nothing may start a run while the weights load
  try { next = await loadNet(which); } finally { running = false; $("go").disabled = false; }
  if (shown && next !== model) {                // carry the picture over, so Save and "Use current result" still have it
    if (!next.planKey) next.plan(1, S, S);
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(model.dBuf, 0, next.dBuf, 0, 3 * S * S * 4);
    device.queue.submit([enc.finish()]);
  }
  model = next;
  net = which;
  for (const b of $("net").children) b.setAttribute("aria-pressed", b.dataset.v === net);
  const stu = net === "student";
  $("stepsRow").hidden = stu; $("kRow").hidden = !stu; $("cfgRow").hidden = stu; $("kHint").hidden = !stu; $("tHint").hidden = stu;
  const u = new URL(location.href);
  if (stu) { u.searchParams.set("net", "student"); u.searchParams.set("steps", kSteps); }
  else { u.searchParams.delete("net"); if (u.searchParams.get("steps") && +u.searchParams.get("steps") <= 4) u.searchParams.delete("steps"); }
  history.replaceState(null, "", u);
}

function setK(k) {
  kSteps = [1, 2, 4].includes(k) ? k : 2;
  for (const b of $("ksteps").children) b.setAttribute("aria-pressed", +b.dataset.v === kSteps);
  if (net === "student") { const u = new URL(location.href); u.searchParams.set("steps", kSteps); history.replaceState(null, "", u); }
}

// The prompt picker: shown for a tag model (manifest "tags": true with more than 3 classes), or with ?tagsdemo=1.
async function setupTags() {
  const real = !!(model.man.tags && model.man.nclass > 3), demo = q0.get("tagsdemo") === "1";
  if (!real && !demo) return;
  try {
    const [buf, vocab] = await Promise.all([fetch("tags/tags.bin").then((r) => { if (!r.ok) throw new Error(`tags.bin ${r.status}`); return r.arrayBuffer(); }),
      fetch("tags/vocab.json").then((r) => { if (!r.ok) throw new Error(`vocab.json ${r.status}`); return r.json(); })]);
    const ix = loadIndex(buf, vocab);
    if (real && ix.T !== model.man.nclass) throw new Error(`the model has ${model.man.nclass} tags, the index ${ix.T}`);
    tagReal = real;
    tagRows = parseTags(ix, q0.get("tags"));
    tagIx = ix;
    $("tagRow").hidden = false;
    $("cls").closest(".row").hidden = true;
    $("blend").closest(".row").hidden = true;
    mountPicker(ix, { rows: tagRows, onChange: () => {
      setQ("tags", tagRows.length ? formatTags(ix, tagRows) : null);
      if (!running && (mode === "noise" || hasPicture)) generate();
    } });
    setQ("tags", tagRows.length ? formatTags(ix, tagRows) : null);
    log("picker", { real, tags: ix.T, initial: formatTags(ix, tagRows) });
  } catch (e) {
    log("picker failed", { error: e.message });
    if (window.Relay) Relay.error(`picker: ${e.message}`);
  }
}

async function main() {
  $("title").textContent = M.title;
  $("sub").innerHTML = M.sub + TAIL + SRC;
  $("clsLabel").textContent = M.label;
  $("what").textContent = M.what;
  for (const b of $("mdl").children) {
    b.setAttribute("aria-pressed", b.dataset.v === MK);
    b.addEventListener("click", () => { if (b.dataset.v !== MK) location.search = `?m=${b.dataset.v}`; });
    // a model whose weights are not published yet stays disabled
    if (b.dataset.v !== MK) fetch(`${MODELS[b.dataset.v].dir}/manifest.json`, { method: "HEAD" }).then((r) => {
      if (!r.ok) { b.disabled = true; b.title = "Still training"; }
    }).catch(() => { b.disabled = true; });
  }
  const fail = () => { $("nogpu").style.display = "block"; $("app").style.display = "none"; };
  if (!navigator.gpu) return fail();
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) return fail();
  device = await adapter.requestDevice({ requiredLimits: {
    maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
    maxBufferSize: adapter.limits.maxBufferSize,
    maxStorageBuffersPerShaderStage: adapter.limits.maxStorageBuffersPerShaderStage,
    maxComputeWorkgroupStorageSize: adapter.limits.maxComputeWorkgroupStorageSize } });
  device.lost.then((i) => { status.textContent = `GPU device lost: ${i.message}`; });
  viewer = new Viewer(device, canvas, navigator.gpu.getPreferredCanvasFormat());
  model = await loadNet("teacher");
  names = model.man.names;
  loadUpsampler();
  log("start", { m: MK, adapter: adapter.info ? `${adapter.info.vendor} ${adapter.info.architecture}` : "" });
  // the student switch shows only when this model has a published student
  if (M.student) {
    studentOk = await fetch(`${M.student}/manifest.json`, { method: "HEAD" }).then((r) => r.ok).catch(() => false);
    $("netRow").hidden = !studentOk;
    $("live").hidden = !studentOk;
  }
  await setupTags();
  const cap = (n) => n[0].toUpperCase() + n.slice(1);
  for (const [i, n] of names.entries()) {
    const b = document.createElement("button");
    b.dataset.v = i; b.textContent = cap(n);
    $("cls").append(b);
    $("blend").add(new Option(cap(n), i));
  }
  setCls(cls);
  // shareable settings: ?m=faces&a=man,%20smiling&steps=24&cfg=2&seed=123 (m: animals or faces; a: a class name)
  const q = q0;
  if (q.has("a") && names.includes(q.get("a"))) setCls(names.indexOf(q.get("a")));
  // ?net=student&steps=1|2|4 opens the distilled student; otherwise steps and cfg set the teacher's sliders
  const wantStudent = q.get("net") === "student" && studentOk;
  setK(wantStudent && q.has("steps") ? +q.get("steps") : 2);
  if (!wantStudent) for (const k of ["steps", "cfg"]) if (q.has(k)) { $(k).value = q.get(k); $(`${k}V`).textContent = $(k).value; }
  await setNet(wantStudent ? "student" : "teacher");
  $("net").addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b || running || b.dataset.v === net) return;
    try { await setNet(b.dataset.v); status.textContent = "Ready"; if (mode === "noise") generate(); }
    catch (err) { status.textContent = `Error: ${err.message}`; if (window.Relay) Relay.error(`load: ${err.message}`); }
  });
  $("ksteps").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    setK(+b.dataset.v);
    if (!running && mode === "noise") generate();
  });
  if (q.has("seed") && Number.isFinite(+q.get("seed"))) seed = +q.get("seed");
  addEventListener("resize", resize);
  resize();
  for (const id of ["steps", "cfg", "strength", "brush", "blendAmt"]) {
    $(id).addEventListener("input", () => { $(`${id}V`).textContent = $(id).value; });
  }
  $("size").addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    setSize(+b.dataset.v);
    if (size === HI && !upFresh && shown && !running) await upscale();
  });
  $("smooth").addEventListener("change", () => { draw(); ov.style.imageRendering = $("smooth").checked ? "auto" : "pixelated"; });
  $("cls").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (live) { liveNext = +b.dataset.v; return; }
    setCls(+b.dataset.v);
    if (!running && (mode === "noise" || hasPicture)) generate();
  });
  $("mode").addEventListener("click", (e) => { if (live) return; const b = e.target.closest("button"); if (b) setMode(b.dataset.v); });
  $("tool").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { setTool(b.dataset.v); showPicture(true); } });
  $("upBtn").addEventListener("click", () => $("file").click());
  $("file").addEventListener("change", () => { if ($("file").files[0]) upload($("file").files[0]); $("file").value = ""; });
  $("useRes").addEventListener("click", useResult);
  $("sketch").addEventListener("click", blankPicture);
  $("clearMask").addEventListener("click", () => { mctx.clearRect(0, 0, S, S); showPicture(true); });
  $("showSrc").addEventListener("click", () => showPicture(!editing));
  ov.addEventListener("pointerdown", (e) => { if (running) return; drawing = true; last = null; ov.setPointerCapture(e.pointerId); stroke(e); });
  ov.addEventListener("pointermove", (e) => { if (drawing) stroke(e); });
  for (const ev of ["pointerup", "pointercancel"]) ov.addEventListener(ev, () => { drawing = false; last = null; });
  $("go").addEventListener("click", () => generate());
  $("live").addEventListener("click", toggleLive);
  $("save").addEventListener("click", save);
  $("auto").addEventListener("change", () => {
    setQ("auto", $("auto").checked ? "1" : null);
    if ($("auto").checked && !running) generate();
  });
  setMode("noise");
  status.textContent = "Ready";
  // ?live=1 opens in live mode (student only); ?auto=1 with Auto-generate on
  if (q.get("live") === "1" && studentOk) toggleLive();
  else { if (q.get("auto") === "1") $("auto").checked = true; generate(); }
}

main().catch((e) => { status.textContent = `Error: ${e.message}`; console.error(e); });
