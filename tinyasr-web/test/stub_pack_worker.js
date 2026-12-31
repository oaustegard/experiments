// A pack worker for check_page.mjs that loads any model but `small`, for which it reports a missing GPU.
self.onmessage = ({ data: m }) => {
  if (m.type === "load") self.postMessage(/small/.test(m.model) ? { type: "error", message: "no WebGPU adapter" } : { type: "ready", model: m.model, cached: false });
  else self.postMessage({ type: "complete", text: "stub", chunks: [{ timestamp: [0, 1], text: "stub" }], elapsed: 0.1 });
};
