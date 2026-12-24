// Fixture loader. Each page is a folder with data.bin (raw little-endian), index.json [{name, dtype, shape, off}],
// meta.json {name: value} and page.png. Written by ref.py; read by the check_*.mjs scripts and nets-tape.mjs.
//
//   loadPage(dir) -> {meta, names, index, get(name)}     get: {dtype, dims, data} for an array, the JSON value otherwise
//   loadPrim(fx)  -> the same for fx/prim (prims.py)      loadVec(fx) -> {names, get, cases}: fx/prim/vec, the resize cases
//   listPages(fx) -> page names
//
// Two stored dtypes are expanded on reading, so callers never see them:
//   ink8 -> f32   ink = fround(1 - fround(v / 255)), stored as v     bits -> u8   a 0/1 map, first pixel in the high bit
//
// Names. gray, gray_norm, gray_rot (the upright page) | orient, votes, boxes, quads, regs, zoomed, dense, vrules |
// route_boxes, keep, geo, route_batches, script, math, hand, doc_hm, nt; the same with "route2." after LineNet |
// linenet.lines .used .boxes .poly .crop{i} |
// rec.args .boxes .jobs [{i, kind, vertical, W}] .points (quad: 8 numbers; box: 4, then zeros) .M .crop{j} .chunks .cmap [[i, job]]
//   .out_main .out_hw .out_fb1 .out_fb2 [[i, text, hw, conf]] .hw_calls .hw{n}.crop{j} .fallback1 .fallback2 .emb_i .emb .dropped |
// math.lines_before .lines_after .sel .kept .pre_feats .pre_z .read{n} .read{n}.crop{j} (the last calls are the continuations)
//   .accept [{i, text, conf, z, accepted}] .feats .n, lines.emb, lines.has_emb |
// layout.args .sort .f .ge .hr .vr .order .grp .cellg .cls .cont [[line, ...] per hop] .lines .doc (before the engine's audit) |
// tables [{args, result}] (int-keyed maps as [[key, value]]) | doc, markdown, markdown_furniture, and _fp16 / _int8 of doc and markdown |
// tape: every net call in order; net{k} is its entry {k, name, H, W, B, ...} and its arrays are
//   orientPage, orientLine, routeEnc, linenet: in_x (in_w) out     det: in_x seg dist, reg when entry.regions
//   routePage: in_emb in_geo script ink math hw_page               rec (entry.group, T): in_x in_w ids peak len ink, emb for "base"
//   mathEnc (entry.state): in_x in_w                               rel2 (entry.n): in_f in_ge in_emb in_has succ start same cell row col before cls cspan rspan, *_logits
//   mathStep (entry.state, step, banId, force): in_tok alive ids prob, all B rows; a finished row has tok 0, alive 0, id -1
// info, coverage, ran.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const INK = Float32Array.from({ length: 256 }, (_, v) => 1 - Math.fround(v / 255));
const TYPES = { u8: Uint8Array, i32: Int32Array, f32: Float32Array, f64: Float64Array };
export const count = (dims) => dims.reduce((a, b) => a * b, 1);
export const byteLength = (dtype, dims) => {
  const n = count(dims);
  if (dtype === "bits") return Math.ceil(n / 8);
  if (dtype === "ink8") return n;
  if (!TYPES[dtype]) throw new Error("unknown dtype " + dtype);
  return n * TYPES[dtype].BYTES_PER_ELEMENT;
};
const json = (f) => JSON.parse(readFileSync(f, "utf8"));

function expand(buf, dtype, dims, off) {
  const bytes = byteLength(dtype, dims);
  if (off < 0 || off + bytes > buf.byteLength) throw new Error(`needs bytes ${off}..${off + bytes} of ${buf.byteLength}`);
  const raw = new Uint8Array(buf.buffer, buf.byteOffset + off, bytes);
  if (dtype === "ink8") return { dtype: "f32", dims, data: Float32Array.from(raw, (v) => INK[v]) };
  if (dtype === "bits") {
    const data = new Uint8Array(count(dims));
    for (let i = 0; i < data.length; i++) data[i] = (raw[i >> 3] >> (7 - (i & 7))) & 1;
    return { dtype: "u8", dims, data };
  }
  return { dtype, dims, data: new TYPES[dtype](raw.slice().buffer) };
}

export function loadPage(dir) {
  const index = json(join(dir, "index.json")), meta = json(join(dir, "meta.json"));
  const buf = readFileSync(join(dir, "data.bin")), at = new Map(index.map((e) => [e.name, e]));
  return {
    meta, index, bytes: buf.byteLength, names: [...at.keys(), ...Object.keys(meta)],
    has: (name) => at.has(name) || Object.hasOwn(meta, name),
    get(name) {
      const e = at.get(name);
      if (e) return expand(buf, e.dtype, e.shape, e.off);
      if (Object.hasOwn(meta, name)) return meta[name];
      throw new Error(`${dir} has no ${name}`);
    },
  };
}
export const loadPrim = (fx) => loadPage(join(fx, "prim"));
export const listPages = (fx) => readdirSync(fx, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== "prim" && existsSync(join(fx, d.name, "index.json"))).map((d) => d.name).sort();

const NP = { uint8: "u8", int32: "i32", float32: "f32", float64: "f64" };
export function loadVec(fx) {
  const dir = join(fx, "prim", "vec"), index = json(join(dir, "index.json"));
  const cases = readFileSync(join(dir, "cases.txt"), "utf8").trim().split("\n").map((l) => {
    const [i, kind, sw, sh, dw, dh, f] = l.split(" ");
    return { src: "s" + i, out: "o" + i, kind, sw: +sw, sh: +sh, dw: +dw, dh: +dh, fx: +f };
  });
  return {
    names: Object.keys(index), cases,
    get(name) {
      const [type, dims] = index[name], buf = readFileSync(join(dir, name + ".bin"));
      let out;
      if (type === "int64") {                          // sizes: they fit an i32
        if (buf.byteLength !== 8 * count(dims)) throw new Error(`${name}.bin has ${buf.byteLength} bytes`);
        out = { dtype: "i32", dims, data: Int32Array.from({ length: count(dims) }, (_, k) => Number(buf.readBigInt64LE(8 * k))) };
      } else {
        if (buf.byteLength !== byteLength(NP[type], dims)) throw new Error(`${name}.bin has ${buf.byteLength} bytes, shape ${dims} of ${type}`);
        out = expand(buf, NP[type], dims, 0);
      }
      return out;
    },
  };
}
