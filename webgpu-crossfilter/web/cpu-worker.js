// One core's share of the rows. Messages carry { id, op, args }; every one is answered in order.
import { CpuFilter } from "./cpu.js";
let f;
onmessage = ({ data: { id, op, args } }) => {
  try {
    if (op === "new") { f = new CpuFilter(...args); return postMessage({ id }); }
    const r = f[op](...args);
    postMessage({ id, r }, r?.counts ? [r.counts.buffer] : []);
  } catch (e) { postMessage({ id, error: String(e.message || e) }); }
};
