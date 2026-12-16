// A minimal reader for ONNX model files (protobuf ModelProto): the graph's nodes, attributes,
// initializers, inputs and outputs, the default-domain opset and the model's metadata. Fields the
// executors in graph.js and gpu.js do not use (doc strings, subgraphs, sparse tensors) are skipped.
// A tensor stored as external data raises an error when it is read.
//
//   const { graph, meta, opset } = parseModel(bytes);   // bytes: Uint8Array of a .onnx file

class Reader {
  constructor(buf, pos = 0, end = buf.length) { this.b = buf; this.p = pos; this.end = end; }
  varint() {
    // up to 64 bits; values past 2^53 lose precision (only int64 fields that hold small numbers here)
    let lo = 0, hi = 0, shift = 0, byte;
    do {
      byte = this.b[this.p++];
      if (shift < 28) lo |= (byte & 0x7f) << shift;
      else if (shift === 28) { lo |= (byte & 0x0f) << 28; hi |= (byte & 0x7f) >> 4; }
      else hi |= (byte & 0x7f) << (shift - 32);
      shift += 7;
    } while (byte & 0x80);
    lo >>>= 0; hi >>>= 0;
    // two's complement int64 for negative values
    if (hi & 0x80000000) return -((~hi >>> 0) * 4294967296 + (~lo >>> 0) + 1);
    return hi * 4294967296 + lo;
  }
  bytes() { const n = this.varint(); const s = this.b.subarray(this.p, this.p + n); this.p += n; return s; }
  sub() { const n = this.varint(); const r = new Reader(this.b, this.p, this.p + n); this.p += n; return r; }
  skip(wire) {
    if (wire === 0) this.varint();
    else if (wire === 1) this.p += 8;
    else if (wire === 2) { const n = this.varint(); this.p += n; }
    else if (wire === 5) this.p += 4;
    else throw new Error(`protobuf wire type ${wire}`);
  }
  *fields() {
    while (this.p < this.end) {
      const key = this.varint();
      yield [Math.floor(key / 8), key & 7];
    }
  }
  f32() { const v = new DataView(this.b.buffer, this.b.byteOffset + this.p, 4).getFloat32(0, true); this.p += 4; return v; }
}

const utf8 = new TextDecoder();
const str = (r) => utf8.decode(r.bytes());

// packed or unpacked repeated varints / floats
function repeatedVarint(r, wire, out) {
  if (wire === 2) { const s = r.sub(); while (s.p < s.end) out.push(s.varint()); }
  else out.push(r.varint());
}
function repeatedFloat(r, wire, out) {
  if (wire === 2) { const s = r.sub(); while (s.p < s.end) out.push(s.f32()); }
  else out.push(r.f32());
}

// TensorProto.DataType
export const DT = { FLOAT: 1, UINT8: 2, INT8: 3, INT32: 6, INT64: 7, BOOL: 9, FLOAT16: 10, DOUBLE: 11, INT4: 22, UINT4: 21 };

function tensor(r) {
  const t = { name: "", dims: [], dtype: 0, raw: null, floats: [], ints: [], external: false };
  for (const [f, w] of r.fields()) {
    if (f === 1) repeatedVarint(r, w, t.dims);
    else if (f === 2) t.dtype = r.varint();
    else if (f === 4) repeatedFloat(r, w, t.floats);
    else if (f === 5 || f === 7) repeatedVarint(r, w, t.ints); // int32_data, int64_data
    else if (f === 8) t.name = str(r);
    else if (f === 9) t.raw = r.bytes();
    else if (f === 14) t.external = r.varint() === 1; // data_location EXTERNAL
    else r.skip(w);
  }
  return t;
}

function attribute(r) {
  const a = { name: "", type: 0, f: 0, i: 0, s: null, t: null, floats: [], ints: [] };
  for (const [f, w] of r.fields()) {
    if (f === 1) a.name = str(r);
    else if (f === 2) a.f = r.f32();
    else if (f === 3) a.i = r.varint();
    else if (f === 4) a.s = str(r);
    else if (f === 5) a.t = tensor(r.sub());
    else if (f === 7) repeatedFloat(r, w, a.floats);
    else if (f === 8) repeatedVarint(r, w, a.ints);
    else if (f === 20) a.type = r.varint();
    else r.skip(w);
  }
  // AttributeProto.AttributeType: FLOAT 1, INT 2, STRING 3, TENSOR 4, FLOATS 6, INTS 7
  const v = { 1: a.f, 2: a.i, 3: a.s, 4: a.t, 6: a.floats, 7: a.ints }[a.type];
  return [a.name, v];
}

function node(r) {
  const n = { op: "", name: "", inputs: [], outputs: [], attrs: {} };
  for (const [f, w] of r.fields()) {
    if (f === 1) n.inputs.push(str(r));
    else if (f === 2) n.outputs.push(str(r));
    else if (f === 3) n.name = str(r);
    else if (f === 4) n.op = str(r);
    else if (f === 5) { const [k, v] = attribute(r.sub()); n.attrs[k] = v; }
    else r.skip(w);
  }
  return n;
}

function valueInfo(r) {
  let name = "";
  const dims = [];
  for (const [f, w] of r.fields()) {
    if (f === 1) name = str(r);
    else if (f === 2) {
      // TypeProto -> tensor_type (1) -> shape (2) -> dim (1) -> dim_value (1) | dim_param (2)
      const tp = r.sub();
      for (const [f2, w2] of tp.fields()) {
        if (f2 !== 1) { tp.skip(w2); continue; }
        const tt = tp.sub();
        for (const [f3, w3] of tt.fields()) {
          if (f3 !== 2) { tt.skip(w3); continue; }
          const sh = tt.sub();
          for (const [f4, w4] of sh.fields()) {
            if (f4 !== 1) { sh.skip(w4); continue; }
            const d = sh.sub();
            let v = null;
            for (const [f5, w5] of d.fields()) {
              if (f5 === 1) v = d.varint();
              else if (f5 === 2) v = str(d);
              else d.skip(w5);
            }
            dims.push(v);
          }
        }
      }
    } else r.skip(w);
  }
  return { name, dims };
}

function graph(r) {
  const g = { nodes: [], inits: [], inputs: [], outputs: [] };
  for (const [f, w] of r.fields()) {
    if (f === 1) g.nodes.push(node(r.sub()));
    else if (f === 5) g.inits.push(tensor(r.sub()));
    else if (f === 11) g.inputs.push(valueInfo(r.sub()));
    else if (f === 12) g.outputs.push(valueInfo(r.sub()));
    else r.skip(w);
  }
  return g;
}

// bytes: Uint8Array of a .onnx file -> {graph, meta, opset}
export function parseModel(bytes) {
  const r = new Reader(bytes);
  const out = { graph: null, meta: {}, opset: 0 };
  for (const [f, w] of r.fields()) {
    if (f === 7) out.graph = graph(r.sub());
    else if (f === 14) {
      const s = r.sub();
      let k = "", v = "";
      for (const [f2, w2] of s.fields()) { if (f2 === 1) k = str(s); else if (f2 === 2) v = str(s); else s.skip(w2); }
      out.meta[k] = v;
    } else if (f === 8) {
      const s = r.sub();
      let domain = "", version = 0;
      for (const [f2, w2] of s.fields()) { if (f2 === 1) domain = str(s); else if (f2 === 2) version = s.varint(); else s.skip(w2); }
      if (!domain) out.opset = version;
    } else r.skip(w);
  }
  return out;
}

// float16 bits -> float32 value
export function f16ToF32(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

// float32 -> nearest float16 value (round half to even), returned as a float
const F16_BUF = new Float32Array(1), F16_U = new Uint32Array(F16_BUF.buffer);
export function f16Round(x) {
  if (!Number.isFinite(x) || x === 0) return x;
  F16_BUF[0] = x;
  const u = F16_U[0], sign = u >>> 31, exp = (u >>> 23) & 0xff;
  let e = exp - 127 + 15, m = u & 0x7fffff;
  let h;
  if (e >= 31) h = 0x7c00; // overflow -> inf
  else if (e <= 0) {
    // subnormal half
    if (e < -10) h = 0;
    else {
      m |= 0x800000;
      const shift = 14 - e;
      let hm = m >>> shift;
      const rem = m & ((1 << shift) - 1), half = 1 << (shift - 1);
      if (rem > half || (rem === half && (hm & 1))) hm++;
      h = hm;
    }
  } else {
    let hm = m >>> 13;
    const rem = m & 0x1fff;
    if (rem > 0x1000 || (rem === 0x1000 && (hm & 1))) hm++;
    h = (e << 10) + hm; // a carry rolls into the exponent
  }
  return f16ToF32(h | (sign << 15));
}

// A TensorProto -> {dtype: "f32" | "f16" | "i64" | "bool" | "i8" | "i4" ..., dims, data}
// Integer tensors become Float64Array (exact up to 2^53), float16 becomes Float32Array of its values.
export function tensorData(t) {
  if (t.external) throw new Error(`tensor ${t.name}: stored as external data, which this reader does not load`);
  const n = t.dims.reduce((a, b) => a * b, 1);
  const raw = t.raw;
  const dv = raw ? new DataView(raw.buffer, raw.byteOffset, raw.byteLength) : null;
  switch (t.dtype) {
    case DT.FLOAT: {
      const d = new Float32Array(n);
      if (raw) for (let i = 0; i < n; i++) d[i] = dv.getFloat32(4 * i, true);
      else d.set(t.floats);
      return { dtype: "f32", dims: t.dims, data: d };
    }
    case DT.FLOAT16: {
      const d = new Float32Array(n);
      if (raw) for (let i = 0; i < n; i++) d[i] = f16ToF32(dv.getUint16(2 * i, true));
      else for (let i = 0; i < n; i++) d[i] = f16ToF32(t.ints[i]);
      return { dtype: "f16", dims: t.dims, data: d };
    }
    case DT.INT64: case DT.INT32: {
      const d = new Float64Array(n);
      if (raw) {
        if (t.dtype === DT.INT64) for (let i = 0; i < n; i++) d[i] = Number(dv.getBigInt64(8 * i, true));
        else for (let i = 0; i < n; i++) d[i] = dv.getInt32(4 * i, true);
      } else d.set(t.ints);
      return { dtype: "i64", dims: t.dims, data: d };
    }
    case DT.INT8: case DT.UINT8: {
      const d = new Float64Array(n);
      if (raw) for (let i = 0; i < n; i++) d[i] = t.dtype === DT.INT8 ? dv.getInt8(i) : dv.getUint8(i);
      else d.set(t.ints);
      return { dtype: "i8", dims: t.dims, data: d };
    }
    case DT.INT4: case DT.UINT4: {
      // two values per byte, the first in the low nibble
      const d = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const byte = raw ? raw[i >> 1] : t.ints[i >> 1];
        let v = i & 1 ? (byte >> 4) & 15 : byte & 15;
        if (t.dtype === DT.INT4 && v > 7) v -= 16;
        d[i] = v;
      }
      return { dtype: "i4", dims: t.dims, data: d };
    }
    case DT.BOOL: {
      const d = new Uint8Array(n);
      if (raw) d.set(raw.subarray(0, n)); else d.set(t.ints);
      return { dtype: "bool", dims: t.dims, data: d };
    }
    default:
      throw new Error(`tensor ${t.name}: data type ${t.dtype} not supported`);
  }
}
