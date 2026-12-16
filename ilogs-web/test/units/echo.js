// Copy kernel over 1000 words (a partial last workgroup): the harness's own known answer.
export const WGSL = (xor) => `
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&src)) { return; }
  dst[i] = src[i] ^ ${xor};
}`;
export async function runEcho(ctx, name, xor) {
  const { gpu } = ctx, N = 1000;
  const input = new Uint32Array(N); let s = 12345;
  for (let i = 0; i < N; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; input[i] = s; }
  const pl = await gpu.pipeline(WGSL(xor), { label: name });
  const a = gpu.buffer(input), b = gpu.buffer(N * 4);
  await gpu.dispatch(pl, [a, b], [Math.ceil(N / 64)], name);
  const got = new Uint32Array(await gpu.readback(b, N * 4));
  return [{ name, got, want: input, shape: [10, 100] }];
}
export const run = (ctx) => runEcho(ctx, "echo", "0u");
