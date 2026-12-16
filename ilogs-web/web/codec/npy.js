// Minimal NPY v1/v2 reader: little-endian int32/int64/uint8, C order.
const DT = {
  "<i4": [Int32Array, 4], "|u1": [Uint8Array, 1], "<i8": [BigInt64Array, 8], "|i1": [Int8Array, 1],
};
export function parseNpy(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length < 10 || u8[0] !== 0x93 || String.fromCharCode(...u8.subarray(1, 6)) !== "NUMPY") throw new Error("npy: bad magic");
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const major = u8[6];
  let hlen, off;
  if (major === 1) { hlen = dv.getUint16(8, true); off = 10; }
  else if (major === 2) { hlen = dv.getUint32(8, true); off = 12; }
  else throw new Error("npy: unsupported version " + major);
  const header = new TextDecoder("latin1").decode(u8.subarray(off, off + hlen));
  const descr = /'descr':\s*'([^']*)'/.exec(header)?.[1];
  const fortran = /'fortran_order':\s*(True|False)/.exec(header)?.[1];
  const shapeS = /'shape':\s*\(([^)]*)\)/.exec(header)?.[1];
  if (descr === undefined || fortran === undefined || shapeS === undefined) throw new Error("npy: bad header");
  if (fortran === "True") throw new Error("npy: fortran order unsupported");
  const dt = DT[descr];
  if (!dt) throw new Error("npy: unsupported dtype " + descr);
  const shape = shapeS.split(",").map((s) => s.trim()).filter(Boolean).map(Number);
  const n = shape.reduce((a, b) => a * b, 1);
  const start = off + hlen;
  if (u8.length - start !== n * dt[1]) throw new Error(`npy: data length ${u8.length - start} != ${n * dt[1]}`);
  const copy = Uint8Array.prototype.slice.call(u8, start); // an aligned copy of its own (a Node Buffer's slice is a view)
  return { data: new dt[0](copy.buffer, 0, n), shape, dtype: descr };
}
