// web/sft.js against a safetensors file written by Python (test/gen_fixture.py): values, shapes, dtypes, and a
// JS write -> parse round trip.
export const noGpu = true;
export async function run({ fetchBytes, sft }) {
  const bytes = await fetchBytes("fixtures/small.safetensors");
  const exp = await (await fetch(new URL("fixtures/small.expect.json", location.href))).json();
  const f = sft.parseSafetensors(bytes), cases = [];
  const want = (k) => { const t = f.tensors[k]; return t.dtype === "I64" ? BigInt64Array.from(exp[k].values, BigInt) : t.data.constructor.from(exp[k].values, Number); };
  for (const k of Object.keys(exp)) {
    cases.push({ name: `sft read ${k} ${f.tensors[k].dtype}`, got: f.tensors[k].data, want: want(k), shape: exp[k].shape });
    cases.push({ name: `sft shape ${k}`, ok: JSON.stringify(f.tensors[k].shape) === JSON.stringify(exp[k].shape) });
  }
  cases.push({ name: "sft metadata", ok: f.meta.note === "ilogs-web sft fixture" });
  const re = sft.parseSafetensors(sft.writeSafetensors({ a: f.tensors.r64.data, b: { data: f.tensors.w8.data, shape: [3, 4] } }));
  cases.push({ name: "sft js write/parse r64", got: re.tensors.a.data, want: f.tensors.r64.data });
  cases.push({ name: "sft js write/parse w8", got: re.tensors.b.data, want: f.tensors.w8.data });
  return cases;
}
