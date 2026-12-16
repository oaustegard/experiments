// Page controller: starts the GPU worker, shows progress, reports every step to the agent log (relay.js).
const BUILD = document.documentElement.dataset.build;
Relay.start({ page: "ilogs-web", build: BUILD });

// A cached copy of this page reloads itself once when build.json says a newer build is out.
try {
  const b = (await (await fetch(new URL("../build.json", import.meta.url), { cache: "no-store" })).json()).build;
  if (b !== BUILD && sessionStorage.getItem("ilogs-web:reload") !== b) {
    sessionStorage.setItem("ilogs-web:reload", b);
    const u = new URL(location.href); u.searchParams.set("b", b); location.replace(u);
  }
} catch { /* offline or no build.json: run what we have */ }

const $ = (id) => document.getElementById(id);
const out = $("out"), bar = $("bar"), stage = $("stage");
const say = (msg, cls) => {
  const line = document.createElement("div");
  line.textContent = msg;
  if (cls) line.className = cls;
  out.append(line);
  out.scrollTop = out.scrollHeight;
};
const MB = (n) => (n / 1e6).toFixed(0);

if (!("gpu" in navigator)) {
  say("This browser has no WebGPU, which the page needs.", "bad");
  Relay.log("no WebGPU");
  $("load").disabled = true;
}

const worker = new Worker(new URL(`worker.js?b=${BUILD}`, import.meta.url), { type: "module" });
const t0 = performance.now();
const pending = new Map();
const call = (op) => new Promise((resolve, reject) => { pending.set(op, { resolve, reject }); worker.postMessage({ op }); });

worker.onmessage = ({ data: m }) => {
  if (m.ev === "log") { if (!m.quiet) say(m.msg); Relay.log("worker: " + m.msg); return; }
  if (m.ev === "progress") {
    bar.max = m.total; bar.value = m.got;
    stage.textContent = m.stage === "download" ? `downloading ${MB(m.got)} / ${MB(m.total)} MB`
      : m.stage === "cache" ? `reading from cache ${MB(m.got)} / ${MB(m.total)} MB`
      : m.stage === "upload" ? "uploading weights to the GPU" : `${m.stage} ${m.got} / ${m.total}`;
    return;
  }
  const op = m.ev === "ready" ? "load" : m.ev === "error" ? m.op : m.ev;
  const p = pending.get(op);
  pending.delete(op);
  if (m.ev === "error") { Relay.error(`${op} failed: ${m.msg}`, { stack: m.stack }); p?.reject(new Error(m.msg)); }
  else p?.resolve(m);
};
worker.onerror = (e) => { say(`worker error: ${e.message}`, "bad"); console.error("worker error", e.message); };

$("load").onclick = async () => {
  $("load").disabled = true;
  try {
    const r = await call("load");
    stage.textContent = "ready";
    const a = r.adapter ? [r.adapter.vendor, r.adapter.arch, r.adapter.desc].filter(Boolean).join(" ") : "unknown GPU";
    say(`Model ready in ${(r.ms_total / 1000).toFixed(1)} s (${r.fromCache ? "from cache" : "downloaded"}) on ${a}.`, "ok");
    Relay.log("model ready", r);
    $("test").disabled = false;
  } catch (e) {
    say(`Loading failed: ${e.message}`, "bad");
    stage.textContent = "failed";
    $("load").disabled = false;
  }
};

$("test").onclick = async () => {
  $("test").disabled = true;
  try {
    const r = await call("selftest");
    stage.textContent = "self-test done";
    say(r.pass ? `Self-test passed: ${r.steps} tokens, every coding bound equal to the reference (${r.ms_per_step} ms per token).`
      : `Self-test FAILED: ${r.mismatches} of ${2 * r.steps} bounds differ; first ${JSON.stringify(r.first)}; GPU errors ${r.gpuErrors.length}`,
    r.pass ? "ok" : "bad");
    Relay.log("selftest", r);
  } catch (e) {
    say(`Self-test failed: ${e.message}`, "bad");
  }
  $("test").disabled = false;
};

Relay.log("page ready", { ms: Math.round(performance.now() - t0), coi: self.crossOriginIsolated });
