// Runs the simulation, the room fit and the analysis of recordings off the page's own thread, one request at a time.
import { Simulator, fitRoom, judge, placementMap } from "./acoustics.js";
import { analyse } from "./sound.js";

const say = (type, data) => postMessage({ type, data }), force = new URL(import.meta.url).searchParams.get("engine");
async function open() {
  if (force === "cpu" || !globalThis.navigator?.gpu) return new Simulator(null);
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" }); if (!adapter) return new Simulator(null);
    const { maxStorageBufferBindingSize, maxBufferSize } = adapter.limits, device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize, maxBufferSize } }), i = adapter.info ?? {};
    device.addEventListener("uncapturederror", (e) => say("log", { m: "gpu error", error: e.error.message.slice(0, 300) }));
    device.lost.then((l) => { say("log", { m: "gpu lost", reason: l.reason, message: l.message }); if (l.reason !== "destroyed") sim = open(); });
    say("log", { m: "engine", kind: "gpu", gpu: `${i.vendor ?? ""} ${i.architecture ?? ""}`.trim() }); return new Simulator(device);
  } catch (e) { say("log", { m: "gpu refused", error: String(e) }); return new Simulator(null); }
}
let sim = open(), fellBack = false;
sim.then((s) => { if (s.kind === "cpu") say("log", { m: "engine", kind: "cpu" }); say("engine", s.kind); });

const jobs = {
  map: (s, a) => placementMap(s, a),
  async fit(s, a) { const r = await fitRoom(s, { ...a, onProgress: (p) => say("progress", p), ...(s.kind === "cpu" ? { starts: [-0.1, 0, 0.1], rounds: 4 } : {}) }), map = await placementMap(s, { ...a.map, L: r.L, gam: r.gam }); return { ...r, map, places: await judge(s, { L: r.L, gam: r.gam, takes: a.takes, map, openings: a.openings }) }; },
  judge: (s, a) => judge(s, a),
  analyse: (s, a) => analyse(a.samples, a.rate),
};
const queue = []; let busy = false;
onmessage = ({ data }) => { if (data.job === "map") for (let i = queue.length - 1; i >= 0; i--) if (queue[i].job === "map") { postMessage({ id: queue[i].id, skipped: true }); queue.splice(i, 1); } queue.push(data); next(); };
async function next() {
  if (busy || !queue.length) return; busy = true; const { id, job, args } = queue.shift(), t = performance.now();
  try {
    let s = await sim, result;
    try { result = await jobs[job](s, args); }
    catch (e) { if (s.kind !== "gpu" || job === "analyse") throw e; say("log", { m: "gpu job failed, using the CPU", job, error: String(e) }); fellBack = true; sim = Promise.resolve(new Simulator(null)); say("engine", "cpu"); s = await sim; result = await jobs[job](s, args); }
    postMessage({ id, result, ms: Math.round(performance.now() - t), kind: s.kind, fellBack });
  } catch (e) { postMessage({ id, error: String(e?.message ?? e) }); }
  busy = false; next();
}
