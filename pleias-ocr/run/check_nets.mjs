// Replays the taped net calls of the fixture pages on a backend and compares every output with Python's.
//   node run/check_nets.mjs FX --ort            every call on onnxruntime-node: ids equal, floats within 1e-3;
//                                               then nets-tape.mjs on its own tapes, unchanged and with one bit flipped
//   node run/check_nets.mjs FX --gpu            on web/nets-gpu.js in headless Chromium (SwiftShader), three parts:
//       1. a subset of the calls, compared with Python: every net, and the shape classes that are quick to compute
//       2. the device memory of every call, at budgets of 256 and 96 MB (the same buffers, dispatches left out). The
//          pages run one after another on one backend, so in the end the weights of all 14 nets, 105 MB, are loaded;
//          at 96 MB a batch may then be over the budget only if it already runs one row at a time
//       3. every int8 file, on one small call each, one row at a time, compared with onnxruntime on the same file
//   ... --gpu --classes     1. covers every shape class (an hour or more on SwiftShader)
//   ... --gpu --full        1. covers every call (many hours)
// Options: --weights DIR  the fp32 files the tapes were recorded with (default FX/../pleias/repo/onnx)
//          --int8 DIR     (default FX/../pleias/int8; "none" skips that part)
//          --budget MB    the GPU backend's budget (default 256; 2. then measures only this one)
//          --pages a,b    --nets det,rec:cjk     only these          --verbose  one line per call
//          --cost         with --gpu: print the peak bytes per row and pixel of W that ROW_COST in nets-gpu.js comes from
//
// The GPU run fails on: a float off by more than 1e-3; under 99.9% of a net's ids equal (each differing frame is
// printed); an op that reads a tensor back from the GPU to run on the CPU (what is left there then depends on
// widths and shapes only); a shader or validation error; device memory (every buffer the page creates, weights and
// pool included) over the budget on a net that splits by rows; and buffers left over between calls.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { listPages, loadPage } from "./fx.mjs";
import { createOrtNets } from "./nets-ort.mjs";
import { createTapeNets, TapeMismatch } from "./nets-tape.mjs";
import { open } from "./serve.mjs";
import { FILES } from "../web/nets-gpu.js";

const args = process.argv.slice(2), VALUED = ["--weights", "--int8", "--budget", "--pages", "--nets"], KNOWN = [...VALUED, "--ort", "--gpu", "--full", "--classes", "--verbose", "--cost"];
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d), flag = (k) => args.includes(k);
const fx = args[0], bad = args.slice(1).filter((a, i) => a.startsWith("--") ? !KNOWN.includes(a) : !VALUED.includes(args[i]));
if (!fx || fx.startsWith("--") || bad.length || flag("--ort") === flag("--gpu")) {
  console.error(`${bad.length ? `unknown: ${bad}\n` : ""}usage: node run/check_nets.mjs FX --ort | --gpu [--classes | --full] [--weights DIR] [--int8 DIR|none] [--budget MB] [--pages a,b] [--nets a,b] [--verbose] [--cost]`);
  process.exit(2);
}
const weights = resolve(opt("--weights", join(fx, "../pleias/repo/onnx"))), int8 = opt("--int8", join(fx, "../pleias/int8"));
const budget = +opt("--budget", 256), TOL = 1e-3, MIN_IDS = 0.999;
const SPLITS = /^(orientLine|routeEnc|rec:|mathEnc|mathStep)/;      // nets with rows to split
for (const d of [weights, ...(int8 === "none" ? [] : [int8])]) if (!existsSync(join(d, "det.onnx"))) { console.error(`no weights in ${d}`); process.exit(2); }

// ------------------------------------------------------------------ the calls
const netOf = (e) => (e.group ? `${e.name}:${e.group}` : e.name);
const pages = listPages(fx).filter((p) => !opt("--pages") || opt("--pages").split(",").includes(p));
let loaded = null;
const pageOf = (p) => (loaded?.name === p ? loaded : (loaded = { name: p, page: loadPage(join(fx, p)) })).page;
const all = pages.flatMap((p) => pageOf(p).get("tape").map((e) => ({ p, e, net: netOf(e) })))
  .filter((c) => !opt("--nets") || opt("--nets").split(",").some((n) => n === c.net || n === c.e.name || (n === "mathStep" && c.net === "mathEnc")));

// The shape class of a call: exact H x W where the net sees a whole page; for batches, W by powers of two and
// whether it is one row, a few or many; for rel2 and routePage, the number of lines by powers of two.
const band = (n) => 2 ** Math.ceil(Math.log2(n));
function shapeClass({ e, net }) {
  if (net === "orientPage") return net;
  if (net === "det" || net === "linenet") return `${net} ${e.H}x${e.W}`;
  if (net === "rel2" || net === "routePage") return `${net} n<=${band(e.n ?? e.N)}`;
  return `${net} W<=${band(e.W)} ${e.B === 1 ? "1 row" : e.B <= 8 ? "2-8 rows" : "9+ rows"}`;
}
// A call's work, roughly: milliseconds on SwiftShader with 4 busy CPUs. It only ranks calls and picks the default run.
const WORK = { "rec:base": 8.9, "rec:cjk": 15, "rec:rtl": 7, "rec:world": 9, "rec:hw_latin": 15, mathEnc: 12, orientLine: 2.2, routeEnc: 1.2 };   // per row and px of W
const work = ({ e, net }) => (net === "rel2" ? 0.8 * e.n ** 2 : net === "routePage" ? 30 * e.N : e.B > 0 && WORK[net] ? WORK[net] * e.B * e.W : 0.12 * e.H * e.W);
const CHEAP = 9000, STEPS = 3;                                   // the default run's limit for one call; decoder steps per math batch
// The cheapest call of every net and of every class whose cheapest is under CHEAP (every class with --classes); for the
// math decoder the first STEPS steps of each chosen batch, and all steps of the batch with the fewest.
function subset(calls, limit) {
  const pick = new Map(), least = new Map();
  for (const c of calls) if (c.net !== "mathStep") for (const [m, k] of [[pick, shapeClass(c)], [least, c.net]]) if (!m.has(k) || work(c) < work(m.get(k))) m.set(k, c);
  const steps = (c) => calls.filter((s) => s.net === "mathStep" && s.p === c.p && s.e.state === c.e.state), cost = (c) => c.e.B * steps(c).length;
  // a batch with several rows, some of which end before others
  const whole = calls.filter((c) => c.net === "mathEnc" && c.e.B > 1 && work(c) < 2 * CHEAP).sort((a, b) => cost(a) - cost(b))[0];
  const chosen = new Set([...least.values(), ...[...pick.values()].filter((c) => work(c) <= limit), ...(whole ? [whole] : [])]);
  const missed = [...pick].filter(([k, c]) => ![...chosen].some((d) => shapeClass(d) === k)).map(([k]) => k);
  for (const c of [...chosen]) if (c.net === "mathEnc") for (const s of steps(c)) if (c === whole || s.e.step < STEPS) chosen.add(s);
  return { calls: calls.filter((c) => chosen.has(c)), classes: pick.size, missed, whole };
}

// ------------------------------------------------------------------ comparison
const KIND = { ids: "id", len: "id", cls: "id", cspan: "id", rspan: "id" };
const stats = new Map(), errors = [], frames = [];
const statOf = (net) => stats.get(net) ?? stats.set(net, { calls: 0, ids: 0, same: 0, max: 0, at: "", ms: 0, peak: 0 }).get(net);

// got: {name: array}, want: {name: array}; frames differing in ids go in `frames`, with their row and position
function compare(c, got, want, label = "") {
  const s = statOf(label + c.net), at = `${c.p} net${c.e.k} ${label}${c.net}`;
  s.calls++;
  for (const [k, w] of Object.entries(want)) {
    if (k === "alive") continue;
    const g = got[k];
    if (!g || g.length !== w.length) { errors.push(`${at}: ${k} has ${g?.length} values, not ${w.length}`); continue; }
    for (let i = 0; i < w.length; i++) {
      if (c.net === "mathStep" && !want.alive[i]) continue;      // Python had dropped this row
      if (KIND[k]) {
        s.ids++;
        if (g[i] === w[i]) s.same++;
        else {
          const T = c.e.T && k === "ids" ? c.e.T : 0;
          frames.push(`${at}: ${k} row ${T ? Math.floor(i / T) : i}${T ? ` frame ${i % T}` : ""}: ${g[i]}, expected ${w[i]}`
            + (want.peak ? ` (probability ${got.peak[i]?.toFixed(4)}, expected ${want.peak[i].toFixed(4)})` : ""));
        }
      } else {
        const d = Math.abs(g[i] - w[i]);
        if (!(d <= s.max)) { s.max = Number.isNaN(d) ? Infinity : d; s.at = `${at} ${k}[${i}]`; }
      }
    }
  }
}
const OUT = {
  orientPage: ["out"], orientLine: ["out"], routeEnc: ["out"], linenet: ["out"], det: ["seg", "dist", "reg"], routePage: ["script", "ink", "math", "hw_page"],
  rec: ["ids", "peak", "len", "ink", "emb"], mathEnc: [], mathStep: ["ids", "prob", "alive"],
  rel2: ["succ", "start", "same", "cell", "row", "col", "before", "cls", "cspan", "rspan"],
};
const taped = ({ p, e }) => Object.fromEntries(OUT[e.name].filter((k) => pageOf(p).has(`net${e.k}.${k}`)).map((k) => [k, pageOf(p).get(`net${e.k}.${k}`).data]));
const inputs = ({ p, e, x }) => Object.fromEntries(["x", "w", "emb", "geo", "tok", "f", "ge", "has"].filter((k) => pageOf(p).has(`net${e.k}.in_${k}`))
  .map((k) => [k, (k === "x" && x) || pageOf(p).get(`net${e.k}.in_${k}`).data]));

// One taped call on any Nets, its outputs under the tape's names. Runs in Node and, by its source, in the page.
async function replay(nets, states, key, e, i) {
  const { B, H, W, N, n } = e;
  if (e.name === "det") { const { seg, dist, reg } = await nets.det(i.x, H, W, e.regions); return { seg, dist, ...(reg ? { reg } : {}) }; }
  if (e.name === "routePage") { const o = await nets.routePage(i.emb, i.geo, N); return { script: o.script, ink: o.ink, math: o.math, hw_page: Float32Array.of(o.hwPage) }; }
  if (e.name === "rec") { const o = await nets.rec(e.group, i.x, B, W, i.w); if (o.T !== e.T) throw new Error(`T is ${o.T}, not ${e.T}`); return { ids: o.ids, peak: o.peak, len: o.len, ink: o.ink, ...(o.emb ? { emb: o.emb } : {}) }; }
  if (e.name === "mathEnc") { states.set(`${key}.${e.state}`, await nets.mathEnc(i.x, B, W, i.w)); return {}; }
  if (e.name === "mathStep") return nets.mathStep(states.get(`${key}.${e.state}`), i.tok, e.step, e.banId);
  if (e.name === "rel2") return nets.rel2(i.f, i.ge, i.emb, i.has, n);
  return { out: await (e.name === "orientPage" ? nets.orientPage(i.x) : e.name === "linenet" ? nets.linenet(i.x, H, W) : nets[e.name](i.x, B, W, i.w)) };
}
// {name: typed array} as bytes and back, for the trips to the page. Also run in both places.
function encode(o) {
  let off = 0;
  const parts = Object.entries(o).map(([name, a]) => { const e = { name, type: a.constructor.name, length: a.length, off }; off += a.byteLength + ((4 - (a.byteLength % 4)) % 4); return [e, a]; });
  const text = new TextEncoder().encode(JSON.stringify(parts.map(([e]) => e))), head = 4 + text.length + ((4 - (text.length % 4)) % 4), out = new Uint8Array(head + off);
  new Uint32Array(out.buffer, 0, 1)[0] = text.length;
  out.set(text, 4);
  for (const [e, a] of parts) out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), head + e.off);
  return out;
}
function decode(bytes) {
  const b = new Uint8Array(bytes).slice(), n = new Uint32Array(b.buffer, 0, 1)[0], head = 4 + n + ((4 - (n % 4)) % 4);
  const T = { Float32Array, Int32Array, Uint8Array };
  return Object.fromEntries(JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))).map((e) => [e.name, new T[e.type](b.buffer, head + e.off, e.length)]));
}
// the last step of a math batch in this run, after which its state is freed
const lastStep = (calls) => { const m = new Map(); for (const c of calls) if (c.net === "mathEnc" || c.net === "mathStep") m.set(`${c.p}.${c.e.state}`, c); return m; };

async function onOrt(nets, calls, each) {
  const states = new Map(), last = lastStep(calls);
  for (const c of calls) {
    const t0 = performance.now(), got = await replay(nets, states, c.p, c.e, inputs(c));
    each(c, got, performance.now() - t0);
    const id = `${c.p}.${c.e.state}`;
    if (last.get(id) === c) { nets.mathFree(states.get(id)); states.delete(id); }
  }
}

// ------------------------------------------------------------------ the browser side
const MB = 1048576;
async function onGpu(dir, calls, each, { dry = false, budgetMB = budget } = {}) {
  const at = new Map(calls.map((c) => [`${c.p}/${c.e.k}`, c])), last = lastStep(calls);
  let result;
  const { page, close } = await open({ extraRoots: { "/weights/": dir }, routes: {
    "/in/": (k) => Buffer.from(encode(inputs(at.get(k)))), "/out/": (k, req) => { result = decode(req.body); return ""; } } });
  try {
    page.setDefaultTimeout(0);
    await page.evaluate(async ({ src, budgetMB, dry }) => {
      const mem = globalThis.mem = { live: 0, peak: 0, pool: 0 }, seen = globalThis.seen = { cpu: {}, back: {}, errors: [] };
      const create = GPUDevice.prototype.createBuffer, kill = GPUBuffer.prototype.destroy, dead = new WeakSet();
      GPUDevice.prototype.createBuffer = function (d) {
        mem.live += d.size;
        if (mem.live > mem.peak) { mem.peak = mem.live; mem.pool = globalThis.nets?.executors.picker.gpu.poolBytes ?? 0; }
        return create.call(this, d);
      };
      if (dry) GPUComputePassEncoder.prototype.dispatchWorkgroups = () => {};
      GPUBuffer.prototype.destroy = function () { if (!dead.has(this)) { dead.add(this); mem.live -= this.size; } return kill.call(this); };
      const { GpuGraph } = await import("/web/webgpu-kit/onnx/gpu.js"), gpuOp = GpuGraph.prototype.gpuOp;
      GpuGraph.prototype.gpuOp = function (n, ins, ...rest) {
        const out = gpuOp.call(this, n, ins, ...rest);
        if (!out) { const to = n.op !== "Shape" && ins.some((t) => t?.gpu) ? seen.back : seen.cpu; to[n.op] = (to[n.op] ?? 0) + 1; }
        return out;
      };
      Object.assign(globalThis, new Function(`${src}; return { replay, encode, decode };`)());
      const { createGpuNets } = await import("/web/nets-gpu.js");
      globalThis.nets = await createGpuNets("/weights", { budgetMB });
      nets.executors.picker.gpu.device.addEventListener("uncapturederror", (e) => seen.errors.push(e.error.message));
      globalThis.states = new Map();
    }, { src: [replay, encode, decode].map(String).join("\n"), budgetMB, dry });
    for (const c of calls) {
      const id = `${c.p}.${c.e.state}`;
      result = null;
      const r = await page.evaluate(async ({ e, p, url, free }) => {
        const i = decode(await (await fetch("/in/" + url)).arrayBuffer());
        seen.cpu = {}; seen.back = {}; seen.errors.length = 0;
        const net = e.group ? `rec:${e.group}` : e.name;
        await nets.ensure(net);
        const t0 = performance.now();
        mem.peak = 0;
        let out;
        try { out = await replay(nets, states, p, e, i); } catch (err) { return { error: err.stack }; }
        const ms = performance.now() - t0, peak = mem.peak, stats = { ...seen };
        await fetch("/out/" + url, { method: "POST", body: encode(out) });
        const parts = ["orientLine", "routeEnc", "rec", "mathEnc"].includes(e.name) ? nets.memory().parts : null;
        if (free) { nets.mathFree(states.get(free)); states.delete(free); }
        // what is on the device between calls: uploaded weights, caches and the pool; anything more is a leak
        let uploaded = 0;
        for (const n of nets.executors.nets.values()) for (const t of (await n).r.wcache.values()) uploaded += t.buf.size;
        const m = nets.memory();
        return { ms, peak, poolAtPeak: mem.pool, parts, cpu: stats.cpu, back: stats.back, errors: [...stats.errors], weights: m.weights, pool: m.pool, stray: mem.live - uploaded - m.pool - m.states, states: m.states, uploaded };
      }, { e: c.e, p: c.p, url: `${c.p}/${c.e.k}`, free: last.get(id) === c && id });
      if (r.error) { errors.push(`${c.p} net${c.e.k} ${c.net}: ${r.error}`); console.log(errors.at(-1)); break; }
      each(c, result, r.ms, r);
    }
  } finally { await close(); }
}

// ------------------------------------------------------------------ runs
const t0 = performance.now(), secs = () => `${((performance.now() - t0) / 1000).toFixed(0)} s`;
const line = (c, ms, more = "") => flag("--verbose") && console.log(`${c.p} net${c.e.k} ${c.net} ${["B", "H", "W", "N", "n", "step"].filter((k) => k in c.e).map((k) => `${k}${c.e[k]}`).join(" ")}: ${ms.toFixed(0)} ms${more}`);
const cpu = new Map();
if (flag("--cost")) await memory(100000);
else if (flag("--ort")) {
  await onOrt(createOrtNets(weights), all, (c, got, ms) => { compare(c, got, taped(c)); statOf(c.net).ms += ms; line(c, ms); });
  console.log(`onnxruntime-node, ${weights}: ${all.length} taped calls of ${pages.length} pages, ${secs()}`);
  if (!opt("--nets")) await tapeSelfTest();
} else {
  const { calls, classes, missed, whole } = flag("--full") ? { calls: all } : subset(all, flag("--classes") ? Infinity : CHEAP);
  if (!flag("--full")) {
    console.log(`computing ${calls.length} of ${all.length} taped calls: the cheapest of every net and of ${classes - missed.length} of ${classes} shape classes (whole-page nets: each H x W; batches: W by powers of two with 1, 2-8 or 9+ rows; `
      + `rel2, routePage: lines by powers of two), and the math decoder's first ${STEPS} steps on each math batch${whole ? `, all steps on ${whole.p}'s batch of ${whole.e.B}` : ""}. The memory of all ${all.length} is measured below.`);
    if (missed.length) console.log(`left to --classes, being slow on SwiftShader: ${missed.join(", ")}`);
  }
  const each = (label) => (c, got, ms, r) => {
    const s = statOf(label + c.net), at = `${c.p} net${c.e.k} ${label}${c.net}`;
    s.ms += ms; s.peak = Math.max(s.peak, r.peak);
    for (const [op, n] of Object.entries(r.cpu)) { const m = cpu.get(c.net) ?? cpu.set(c.net, new Map()).get(c.net); m.set(op, Math.max(m.get(op) ?? 0, n)); }
    for (const [op, n] of Object.entries(r.back)) errors.push(`${at}: ${n} ${op} read a tensor back to run on the CPU`);
    for (const e of r.errors) errors.push(`${at}: GPU error: ${e}`);
    if (Math.abs(r.stray) > 65536) errors.push(`${at}: ${r.stray} bytes on the device are neither weights, caches nor pool`);
    line(c, ms, `, peak ${(r.peak / MB).toFixed(0)} MB (weights ${(r.uploaded / MB).toFixed(0)}, pool ${(r.pool / MB).toFixed(0)}, caches ${(r.states / MB).toFixed(0)})${r.parts ? `, ${r.parts} parts` : ""}`);
  };
  await onGpu(weights, calls, (c, got, ms, r) => { compare(c, got, taped(c)); each("")(c, got, ms, r); });
  console.log(`web/nets-gpu.js on SwiftShader, ${weights}, budget ${budget} MB: ${secs()}`);
  for (const m of !opt("--budget") ? [256, 96] : [budget]) await memory(m);
  if (int8 !== "none") {
    // the cheapest call of each net, a batch of 2 to 8 rows if there is one, and a few decoder steps, at a budget
    // so small that every batch runs one row at a time. det and linenet get a corner of the page.
    const small = new Map(), rowsOk = (c) => !SPLITS.test(c.net) || (c.e.B > 1 && c.e.B <= 8) || !all.some((d) => d.net === c.net && d.e.B > 1 && d.e.B <= 8);
    for (const c of all) if (c.net !== "mathStep" && rowsOk(c) && !(small.has(c.net) && work(small.get(c.net)) <= work(c))) small.set(c.net, c);
    const enc = small.get("mathEnc"), some = all.filter((c) => small.get(c.net) === c || (enc && c.net === "mathStep" && c.p === enc.p && c.e.state === enc.e.state && c.e.step < STEPS)).map((c) => {
      if (c.net !== "det" && c.net !== "linenet") return c;
      const { data, dims: [, W] } = pageOf(c.p).get(`net${c.e.k}.in_x`), S = 256, x = new Float32Array(S * S), top = (c.e.H - S) >> 1, left = (W - S) >> 1;
      for (let y = 0; y < S; y++) x.set(data.subarray((top + y) * W + left, (top + y) * W + left + S), y * S);
      return { ...c, e: { ...c.e, H: S, W: S }, x };
    });
    const ref = new Map();
    await onOrt(createOrtNets(int8), some, (c, got) => ref.set(c, { ...got, ...(c.net === "mathStep" ? { alive: taped(c).alive } : {}) }));
    await onGpu(int8, some, (c, got, ms, r) => { compare(c, got, ref.get(c), "int8 "); each("int8 ")(c, got, ms, r); }, { budgetMB: 1 });
    const ran = new Set(some.map((c) => c.net)), missing = Object.keys(FILES).filter((n) => !ran.has(n));
    if (missing.length && !opt("--nets") && !opt("--pages")) errors.push(`int8 files not run: ${missing}`);
    console.log(`int8 files, ${int8}: ${ran.size} of ${Object.keys(FILES).length} nets loaded and run, one row at a time, and compared with onnxruntime on the same files (det and linenet on a 256 x 256 cut); ${secs()}`);
  }
}

// Every taped call again with the dispatches left out: buffers are made and freed exactly as in a real run, so the
// memory of all calls, the largest batches too, is measured in seconds.
async function memory(budgetMB) {
  const peaks = new Map(), whole = [], single = [], t = performance.now();
  let n = 0, resident = 0;
  const mbOf = (b) => (b / MB).toFixed(0);
  await onGpu(weights, all, (c, got, ms, r) => {
    resident = r.uploaded;
    const m = peaks.get(c.net) ?? peaks.set(c.net, { peak: 0, floor: 0, at: "", parts: 1, cost: 0 }).get(c.net);
    n++;
    if (r.peak > m.peak) Object.assign(m, { peak: r.peak, at: `${c.p} net${c.e.k}` });
    m.parts = Math.max(m.parts, r.parts ?? 1);
    if (SPLITS.test(c.net) && c.e.W) m.cost = Math.max(m.cost, (r.peak - r.uploaded - r.poolAtPeak - (c.net === "mathEnc" ? 0 : r.states)) / (c.e.B * c.e.W));
    for (const [op, k] of Object.entries(r.back)) errors.push(`${c.p} net${c.e.k} ${c.net}: ${k} ${op} read a tensor back to run on the CPU`);
    if (Math.abs(r.stray) > 65536) errors.push(`${c.p} net${c.e.k} ${c.net}: ${r.stray} bytes on the device are neither weights, caches nor pool`);
    if (r.peak <= budgetMB * MB) return;
    if (SPLITS.test(c.net) && (r.parts === c.e.B || (c.net === "mathStep" && budgetMB < budget))) single.push(c.net);
    else if (SPLITS.test(c.net)) errors.push(`${c.p} net${c.e.k} ${c.net} B${c.e.B} W${c.e.W} step${c.e.step}: ${(r.peak / MB).toFixed(0)} MB on the device, over the budget of ${budgetMB} (weights ${(r.uploaded / MB).toFixed(0)}, pool ${(r.poolAtPeak / MB).toFixed(0)}, caches ${(r.states / MB).toFixed(0)})`);
    else whole.push(`${c.net} ${c.e.H ?? c.e.n ?? c.e.N}${c.e.W ? "x" + c.e.W : ""} ${(r.peak / MB).toFixed(0)}`);
  }, { dry: true, budgetMB });
  console.log(`memory of ${n} taped calls at a budget of ${budgetMB} MB, everything on the device counted (${((performance.now() - t) / 1000).toFixed(0)} s). Peak MB: ${[...peaks].map(([k, m]) => `${k} ${(m.peak / MB).toFixed(0)}`).join(", ")}`);
  if (flag("--cost")) for (const [k, m] of peaks) if (m.cost) console.log(`  ${k}: ${m.cost.toFixed(0)} bytes per row and px`);
  const batches = new Map([...peaks].filter(([, m]) => m.parts > 1).map(([k, m]) => [k, m.parts]));
  if (batches.size) console.log(`  batches run in parts, at most: ${[...batches].map(([k, n]) => `${k} ${n}`).join(", ")}`);
  if (single.length) console.log(`  over it, already at one row at a time beside the ${mbOf(resident)} MB of weights all these pages load: ${[...new Set(single)].map((k) => `${k} ${single.filter((x) => x === k).length} calls`).join(", ")}`);
  if (whole.length) console.log(`  over it, with no rows to split: ${[...new Set(whole)].join(", ")}`);
}

// The tape backend accepts its own inputs, returns the taped outputs, and names the place of a flipped bit.
async function tapeSelfTest() {
  let answered = 0, caught = 0;
  for (const p of pages) {
    const nets = createTapeNets(pageOf(p)), states = new Map();
    for (const c of all.filter((c) => c.p === p)) {
      const at = `${p} net${c.e.k} ${c.net}`, ins = inputs(c), field = Object.keys(ins).at(-1), i = ins[field].length >> 1, bits = new Uint32Array(ins[field].buffer);
      bits[i] ^= 1;
      const e = await replay(nets, states, p, c.e, ins).then(() => null, (e) => e);
      if (e instanceof TapeMismatch && e.k === c.e.k && e.index === i && e.message.includes(`net${c.e.k} `)) caught++;
      else errors.push(`${at}: the tape backend did not name the bit flipped at ${field}[${i}]: ${e}`);
      bits[i] ^= 1;
      const got = await replay(nets, states, p, c.e, ins), want = taped(c);
      if (Object.keys(want).every((k) => k === "alive" || (got[k].length === want[k].length && got[k].every((v, j) => v === want[k][j])))) answered++;
      else errors.push(`${at}: the tape backend returned other outputs`);
    }
    for (const s of states.values()) nets.mathFree(s);
    try { nets.done(); } catch (e) { errors.push(`${p}: ${e.message}`); }
  }
  console.log(`nets-tape.mjs: ${answered} of ${all.length} calls answered from the tape, a flipped input bit named in ${caught} of ${all.length}`);
}

// ------------------------------------------------------------------ report
const gpu = flag("--gpu");
let calls = 0;
for (const [net, s] of stats) {
  calls += s.calls;
  const share = s.ids ? s.same / s.ids : 1, ok = s.max <= TOL && share >= (gpu ? MIN_IDS : 1);
  if (!ok) errors.push(`${net}: ${s.max > TOL ? `floats differ by up to ${s.max.toExponential(2)} at ${s.at}` : ""} ${s.ids - s.same} of ${s.ids} ids differ`);
  console.log(`${ok ? "ok  " : "FAIL"} ${net.padEnd(18)} ${String(s.calls).padStart(4)} calls  floats max diff ${s.max.toExponential(2)}  ids ${s.same}/${s.ids}  ${(s.ms / 1000).toFixed(1)} s${gpu ? `  peak ${(s.peak / MB).toFixed(0)} MB` : ""}`);
}
if (gpu) {
  console.log(`CPU ops per run, none of which read a GPU tensor: ${[...cpu].map(([net, m]) => `${net} ${[...m].map(([op, n]) => `${op}:${n}`).join(" ")}`).join("; ")}`);
}
console.log(frames.length ? `${frames.length} ids differ:\n  ${frames.join("\n  ")}` : "no id differs");
if (!calls && !flag("--cost")) errors.push("no call was replayed");
if (errors.length) { console.log(`${errors.length} failures:\n  ${errors.slice(0, 40).join("\n  ")}`); process.exit(1); }
console.log(`all ${calls} calls pass`);
process.exit(0);
