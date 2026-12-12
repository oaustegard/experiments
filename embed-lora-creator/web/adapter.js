// The adapter file (.lora): one LoRA for the packed Ettin-17m embedder, in one self-describing file.
//
//   bytes 0..7    "ELORA1\n\0"
//   bytes 8..11   header length n, uint32 little-endian
//   bytes 12..    header: UTF-8 JSON, padded with spaces so the data starts on a 4-byte boundary
//   then          the tensors as float16 little-endian, in the header's layout order
//
// header = { format: "embed-lora", version: 1, base: { name, sha256, dim, hidden }, rank, scale, targets,
//            dtype: "f16", layout: [{ name, shape, offset }] (offset in elements), prompts, max_tokens, trained }
// Layout names are L<layer>.<Wqkv|Wo|Wi|Wo_mlp>.<A|B>, A [rank, in] and B [out, rank]; a layer computes
// y = W x + scale * B (A x). base.sha256 is the SHA-256 of the model.onnx the adapter was trained against:
// an adapter is only meaningful on that file. run/model.py reads and writes the same format.

const MAGIC = [0x45, 0x4c, 0x4f, 0x52, 0x41, 0x31, 0x0a, 0x00];

const fbuf = new Float32Array(1), ibuf = new Uint32Array(fbuf.buffer);
export function toF16(v) {   // round to nearest even
  fbuf[0] = v;
  const x = ibuf[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 127;
  let m = x & 0x7fffff;
  if (e === 128) return s | 0x7c00 | (m ? 0x200 : 0);
  if (e > 15) return s | 0x7c00;
  if (e >= -14) {
    let h = ((e + 15) << 10) | (m >>> 13);
    const rem = m & 0x1fff;
    if (rem > 0x1000 || (rem === 0x1000 && (h & 1))) h++;
    return s | h;
  }
  if (e < -25) return s;
  m |= 0x800000;
  const shift = -e - 1;   // 14..24
  let h = m >>> shift;
  const rem = m & ((1 << shift) - 1), half = 1 << (shift - 1);
  if (rem > half || (rem === half && (h & 1))) h++;
  return s | h;
}
export function fromF16(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
}

export async function sha256Hex(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

// flat: Float32Array in `layout` order. Returns the file's bytes.
export function packAdapter({ flat, layout, rank, scale, targets, base, prompts, maxTokens = 128, trained = {} }) {
  const header = { format: "embed-lora", version: 1, base, rank, scale, targets, dtype: "f16", layout, prompts, max_tokens: maxTokens, trained };
  let js = new TextEncoder().encode(JSON.stringify(header));
  const padTo = Math.ceil((12 + js.length) / 4) * 4 - 12;
  if (padTo > js.length) { const p = new Uint8Array(padTo).fill(0x20); p.set(js); js = p; }
  const out = new Uint8Array(12 + js.length + flat.length * 2), dv = new DataView(out.buffer);
  out.set(MAGIC, 0);
  dv.setUint32(8, js.length, true);
  out.set(js, 12);
  for (let i = 0; i < flat.length; i++) dv.setUint16(12 + js.length + 2 * i, toF16(flat[i]), true);
  return out;
}

// Returns { header, flat (Float32Array, the float16 values) }.
export function parseAdapter(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (MAGIC.some((b, i) => u8[i] !== b)) throw new Error("not an embed-lora adapter file");
  const n = dv.getUint32(8, true);
  const header = JSON.parse(new TextDecoder().decode(u8.subarray(12, 12 + n)));
  if (header.format !== "embed-lora" || header.version !== 1 || header.dtype !== "f16") throw new Error(`unsupported adapter: ${header.format} v${header.version} ${header.dtype}`);
  const total = header.layout.reduce((a, t) => Math.max(a, t.offset + t.shape.reduce((x, y) => x * y, 1)), 0);
  if (u8.byteLength < 12 + n + 2 * total) throw new Error("adapter file is truncated");
  const flat = new Float32Array(total);
  for (let i = 0; i < total; i++) flat[i] = fromF16(dv.getUint16(12 + n + 2 * i, true));
  return { header, flat };
}
