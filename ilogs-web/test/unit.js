// ?unit=<name> loads test/units/<name>.js, an async run(ctx) returning cases, and sets window.result =
//   { pass, gpuErrors: [{kind,msg}], cases: [{ name, pass, n, mismatches, first, note }] }
// A case is either { name, got, want, shape? } (typed arrays, byte-compared; first mismatch reported with its flat
// index, decoded against shape when given), or { name, ok, note } for checks a unit made itself.
// A unit may export `gpuOpts` ({ maxBindingBytes, maxBufferBytes }) and `noGpu = true`.
import { initGpu } from "../web/gpu.js";
import * as sft from "../web/sft.js";
import * as packjs from "../web/pack.js";
const out = document.getElementById("out");
const log = (s) => { out.textContent += s + "\n"; console.log(s); };
window.result = null;
let build = "dev";
try { build = (await (await fetch("../build.json", { cache: "no-store" })).json()).build; } catch {}
Relay.start({ page: "ilogs-web-unit", build });

const q = new URLSearchParams(location.search);
const name = q.get("unit");
const hex = (v) => typeof v === "bigint" ? "0x" + BigInt.asUintN(64, v).toString(16) : typeof v === "number" && Number.isInteger(v)
  ? "0x" + (v >>> 0).toString(16) : "";
export function compare(got, want, shape) {
  if (got.constructor !== want.constructor) return { n: want.length, mismatches: -1, note: `type ${got.constructor.name} vs ${want.constructor.name}` };
  if (got.length !== want.length) return { n: want.length, mismatches: -1, note: `length ${got.length} vs ${want.length}` };
  let mismatches = 0, first = null;
  for (let i = 0; i < want.length; i++) {
    if (Object.is(got[i], want[i]) || got[i] === want[i]) continue;
    mismatches++;
    if (!first) first = { index: i, idx: shape ? sft.unflatten(i, shape) : null, got: got[i], want: want[i], gotHex: hex(got[i]), wantHex: hex(want[i]) };
  }
  return { n: want.length, mismatches, first };
}
const show = (v) => typeof v === "bigint" ? v.toString() + "n" : String(v);
const fmt = (c) => c.first ? { ...c.first, got: show(c.first.got), want: show(c.first.want) } : null;

async function main() {
  if (!name) throw new Error("no ?unit=<name>");
  const mod = await import(`./units/${name}.js`);
  let gpu = null;
  if (!mod.noGpu) {
    gpu = await initGpu({ ...(mod.gpuOpts ?? {}), log });
    log(`device ready: ${JSON.stringify(gpu.info)}`);
  }
  const fetchBytes = async (p) => { const r = await fetch(new URL(p, location.href)); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
  const ctx = { gpu, device: gpu?.device, log, params: q, fetchBytes, sft, pack: packjs, base: new URL("../", location.href).href };
  let raw;
  try { raw = await mod.run(ctx); }
  catch (e) { raw = [{ name: `${name} (threw)`, ok: false, note: String(e?.message ?? e) }]; }
  const cases = [];
  for (const c of raw) {
    let r;
    if (c.got && c.want) { r = compare(c.got, c.want, c.shape); r.pass = r.mismatches === 0; if (r.mismatches < 0) r.note = r.note; }
    else if (typeof c.mismatches === "number") r = { n: c.n ?? 0, mismatches: c.mismatches, pass: c.mismatches === 0 && (c.n ?? 0) > 0, first: c.first ?? null, note: c.note };
    else r = { n: 0, mismatches: c.ok ? 0 : 1, pass: !!c.ok, note: c.note };
    r.name = c.name; if (r.first && r.first.gotHex === undefined && r.first.index !== undefined) r.first = fmt(r);
    cases.push(r);
    Relay[r.pass ? "log" : "error"](`case ${r.name}: ${r.pass ? "pass" : "FAIL"}`, { n: r.n, mismatches: r.mismatches, first: r.first, note: r.note });
    log(`${r.pass ? "ok  " : "FAIL"} ${r.name}`);
  }
  const gpuErrors = gpu ? gpu.errors : [];
  for (const e of gpuErrors) Relay.error(`gpu ${e.kind}: ${e.msg}`);
  window.result = { unit: name, pass: cases.length > 0 && cases.every((c) => c.pass) && gpuErrors.length === 0, gpuErrors, cases };
}
main().catch((e) => { Relay.error("unit page failed", { e: String(e?.message ?? e) }); window.result = { unit: name, pass: false, gpuErrors: [], cases: [], error: String(e?.message ?? e) }; });
