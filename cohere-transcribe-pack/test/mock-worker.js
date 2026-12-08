// Mock of web/worker.js for page tests: answers the same messages with canned output, no WebGPU.
// The transcript text echoes the language and mode it was asked for, so a test can see what the page sent.
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === "load") {
    self.postMessage({ type: "download", payload: { status: "progress", file: "weights", loaded: 50e6, total: 100e6 } });
    self.postMessage({ type: "download", payload: { status: "progress", file: "weights", loaded: 100e6, total: 100e6 } });
    self.postMessage({ type: "log", message: "mock pack ready " + m.model });
    self.postMessage({ type: "ready", model: m.model, cached: false });
  } else if (m.type === "transcribe") {
    const tag = `lang=${m.language} mode=${m.mode || "-"} task=${m.task || "-"}`;
    self.postMessage({ type: "partial", text: "partial " + tag });
    self.postMessage({ type: "progress", frac: 0.5, windowsDone: 1, totalWindows: 2 });
    const chunks = [
      { timestamp: [0.5, 2.25], text: ` Hello there, ${tag}.` },
      { timestamp: [2.5, 3.75], text: " This is a mock." },
      { timestamp: [3661.5, 3662], text: " Past the hour." },
    ];
    self.postMessage({ type: "complete", text: chunks.map((c) => c.text.trim()).join(" "), chunks,
      words: [{ text: "Hello", timestamp: [0.5, 0.9] }], elapsed: 1.5, language: m.language === "auto" ? null : m.language });
  }
};
