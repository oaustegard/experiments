// Runs PHP off the main thread. The page sends the compiled module once, then a script.
importScripts(`phpcob.js${location.search}`, `phprun.js${location.search}`);

let wasm = null;
const jobs = [];

async function drain() {
  if (!wasm) return;
  while (jobs.length) {
    const { source } = jobs.shift();
    try {
      const r = await runPhp(createPhpcob, wasm, source);
      postMessage({ type: "done", ...r }, [r.stdout.buffer, r.stderr.buffer]);
    } catch (e) {
      postMessage({ type: "fail", message: `The interpreter could not start: ${(e && e.message) || e}` });
    }
  }
}

onmessage = (e) => {
  if (e.data.type === "module") wasm = e.data.module;
  else if (e.data.type === "run") jobs.push(e.data);
  drain();
};
