// A shader with a compile error: the run must fail and print the compiler message.
export async function run({ gpu }) {
  await gpu.pipeline(`@compute @workgroup_size(1) fn main() { let x: u32 = 1.5 + undefined_name; }`, { label: "compile_bad" });
  return [{ name: "compile_bad", ok: true }];
}
