// web/pack.js on a tiny pack in fixtures/pack: streams shards to the GPU with sha256 verification, then reads tensor windows back.
export async function run({ gpu, pack, base }) {
  const p = await pack.loadPack(base + "test/fixtures/pack/manifest.json", gpu.device, { verify: true });
  const w = p.tensor("L0.w"), m = p.tensor("H.m");
  const gw = new Int8Array(await gpu.readback(w.buffer, w.size, w.offset));
  const gm = new Int32Array(await gpu.readback(m.buffer, m.size, m.offset));
  return [{ name: "pack L0.w", got: gw, want: Int8Array.from({ length: 200 }, (_, i) => i - 100) },
          { name: "pack H.m", got: gm, want: Int32Array.from({ length: 100 }, (_, i) => 100 + i) }];
}
