// Minimal safetensors reader/writer: 8-byte LE header length, JSON header, raw little-endian bytes.
// Supports I8, U8, I16, I32, U32, I64, F32. int64 comes back as BigInt64Array.
const DT = {
  I8: [Int8Array, 1], U8: [Uint8Array, 1], I16: [Int16Array, 2], I32: [Int32Array, 4],
  U32: [Uint32Array, 4], I64: [BigInt64Array, 8], F32: [Float32Array, 4],
};
export const DTYPE_OF = new Map([[Int8Array, "I8"], [Uint8Array, "U8"], [Int16Array, "I16"], [Int32Array, "I32"],
  [Uint32Array, "U32"], [BigInt64Array, "I64"], [Float32Array, "F32"]]);

// Returns { meta, tensors: { name: { dtype, shape, begin, end, bytes: Uint8Array view, data: typed array (copy) } } }.
// `buf` is an ArrayBuffer or a Uint8Array.
export function parseSafetensors(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const hlen = Number(dv.getBigUint64(0, true));
  if (hlen <= 0 || 8 + hlen > u8.byteLength) throw new Error(`safetensors: bad header length ${hlen}`);
  const header = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hlen)));
  const base = 8 + hlen;
  const meta = header.__metadata__ ?? {};
  const tensors = {};
  for (const [name, t] of Object.entries(header)) {
    if (name === "__metadata__") continue;
    const d = DT[t.dtype];
    if (!d) throw new Error(`safetensors: tensor ${name} has unsupported dtype ${t.dtype}`);
    const [begin, end] = t.data_offsets;
    const n = t.shape.reduce((a, b) => a * b, 1);
    if (end - begin !== n * d[1]) throw new Error(`safetensors: ${name} spans ${end - begin} bytes, shape ${t.shape} wants ${n * d[1]}`);
    if (base + end > u8.byteLength) throw new Error(`safetensors: ${name} runs past the end of the file`);
    const bytes = u8.subarray(base + begin, base + end);
    // copy so the typed array is aligned whatever the source offset
    const data = new d[0](bytes.slice().buffer);
    tensors[name] = { dtype: t.dtype, shape: t.shape, begin, end, bytes, data };
  }
  return { meta, tensors, headerBytes: 8 + hlen };
}

// entries: { name: typedArray | { data, shape } }. Header padded with spaces to a multiple of 8.
export function writeSafetensors(entries, meta) {
  const header = {}; if (meta) header.__metadata__ = meta;
  let off = 0; const parts = [];
  for (const [name, v] of Object.entries(entries)) {
    const data = v.data ?? v, shape = v.shape ?? [data.length];
    const dtype = DTYPE_OF.get(data.constructor);
    if (!dtype) throw new Error(`safetensors: cannot write ${name}`);
    const b = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    header[name] = { dtype, shape, data_offsets: [off, off + b.length] };
    off += b.length; parts.push(b);
  }
  let hj = JSON.stringify(header); while ((8 + hj.length) % 8) hj += " ";
  const out = new Uint8Array(8 + hj.length + off);
  new DataView(out.buffer).setBigUint64(0, BigInt(hj.length), true);
  out.set(new TextEncoder().encode(hj), 8);
  let p = 8 + hj.length; for (const b of parts) { out.set(b, p); p += b.length; }
  return out;
}

// Decode a flat index into dims, e.g. unflatten(1234, [3, 72, 4096]) -> [0, 0, 1234]
export function unflatten(i, shape) {
  const idx = new Array(shape.length);
  for (let k = shape.length - 1; k >= 0; k--) { idx[k] = i % shape[k]; i = Math.floor(i / shape[k]); }
  return idx;
}
