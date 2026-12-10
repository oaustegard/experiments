const V = JSON.parse(new TextDecoder().decode(ctx.inputs.v));
const a = await navigator.gpu.requestAdapter(); const d = await a.requestDevice({ requiredFeatures: a.features.has('shader-f16') ? ['shader-f16'] : [] });
const out = {};
for (const [k, code] of Object.entries(V)) {
  d.pushErrorScope('validation');
  const m = d.createShaderModule({ code, label: k });
  const ci = await m.getCompilationInfo();
  let pe = null;
  try { await d.createComputePipelineAsync({ layout: 'auto', compute: { module: m } }); } catch (e) { pe = String(e.message || e).slice(0, 300); }
  const ve = await d.popErrorScope();
  const msgs = ci.messages.filter(x => x.type === 'error').map(x => `L${x.lineNum}: ${x.message}`);
  out[k] = msgs.length || pe || ve ? { ok: false, msgs, pipeline: pe, scope: ve && ve.message.slice(0, 300) } : { ok: true };
}
ctx.log(JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.ok]))));
return out;
