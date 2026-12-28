// Everything heavy happens here, so the page stays responsive: the GPU engine, the JavaScript it races, and the tape panel.
import { GpuJson, deviceDescriptor } from "./gpujson.js";
import { benchDoc, records, commonNumericKey } from "./bench.js";
import { buildTape } from "./tape.js";

const say = (type, data) => postMessage({ type, ...data });
let ready = null;
async function engine() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("no-webgpu");
  const device = await adapter.requestDevice(deviceDescriptor(adapter));
  device.addEventListener("uncapturederror", (e) => say("log", { level: "error", msg: "GPU error: " + e.error.message }));
  device.lost.then((i) => { ready = null; say("log", { level: "warn", msg: `device lost: ${i.reason} ${i.message}` }); });
  const gj = await GpuJson.create(device), i = adapter.info ?? {};
  say("adapter", { name: [i.vendor, i.architecture, i.description].filter(Boolean).join(" "), maxBytes: gj.maxBytes });
  return gj;
}
const ONLY = ["jsonParse", "jsTape", "gpuTape", "gpuObjects", "jsonColumn", "regexColumn", "gpuColumn"];

const jobs = {
  async race({ size, bytes, name }) {
    const gj = await (ready ??= engine());
    say("status", { text: bytes ? "Checking the file" : "Writing the test document" });
    const b = bytes ? new Uint8Array(bytes) : records(size);
    const opts = { only: ONLY, budgetMs: 1200, minReps: 3, onArm: (arm) => say("arm", { arm }) };
    if (bytes) opts.key = commonNumericKey(b, buildTape(b));
    else { opts.key = "price"; opts.column = (d) => Float64Array.from(d, (r) => r.price); }
    say("result", { row: await benchDoc(gj, name ?? "records", b, opts) });
  },
  async tape({ text }) {
    const b = new TextEncoder().encode(text);
    if (!b.length) return say("tape", { bytes: b, states: [], tokens: [], error: null });
    const gj = await (ready ??= engine());
    const states = (await gj.blogStates(b)).slice();
    let tokens = [], error = null;
    try {
      const t = await gj.parse(b, { copy: true });
      tokens = Array.from({ length: Math.min(t.n, 200) }, (_, i) => [t.t0[i], t.t1[i]]);
    } catch (e) { if (!(e instanceof SyntaxError)) throw e; error = { message: e.message.replace("JSON: ", ""), at: e.position }; }
    say("tape", { bytes: b, states, tokens, error });
  },
};
let queue = Promise.resolve();
onmessage = ({ data }) => {
  queue = queue.then(() => jobs[data.type](data)).catch((e) => say("failed", { job: data.type, message: String(e?.message ?? e), stack: e?.stack ?? "" }));
};
