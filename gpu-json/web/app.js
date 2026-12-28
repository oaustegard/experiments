import { html, render } from "htm/preact";
import { useState, useEffect, useRef } from "preact/hooks";

const log = (m, a) => { try { relay.log(m, a); } catch {} };
const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
const SIZES = [[64e3, "64 KB"], [256e3, "256 KB"], [1e6, "1 MB"], [4e6, "4 MB"], [16e6, "16 MB"], [64e6, "64 MB"]];
const ARMS = {
  jsonParse: "JSON.parse", jsTape: "the index in JavaScript", gpuTape: "the index on the GPU", gpuObjects: "objects by way of the GPU",
  jsonColumn: "one field with JSON.parse", regexColumn: "one field with a regular expression", gpuColumn: "one field on the GPU",
};
const ms = (x) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)) + " ms";
const mb = (n) => (n >= 1e6 ? +(n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + " MB" : Math.round(n / 1e3) + " KB");
const times = (a, b) => (b / a >= 10 ? (b / a).toFixed(0) : (b / a).toFixed(1));

const versus = (gpu, other) => (gpu < other ? `${times(gpu, other)}× faster` : `${times(other, gpu)}× slower`);
function Pair({ title, note, js, gpu, regex, max }) {
  const faster = gpu < js;
  const bars = regex === undefined ? [["JavaScript", js, "js"], ["GPU", gpu, "gpu"]] : [["JSON.parse", js, "js"], ["Regex", regex, "js rx"], ["GPU", gpu, "gpu"]];
  return html`<figure class="pair">
    <figcaption><b>${title}</b> <span>${note}</span></figcaption>
    <div class="bars">
      ${bars.map(([n, v, c]) => html`
        <span class="who">${n}</span>
        <span class="track" title=${`${n}: ${ms(v)}`}><i class=${c} style=${`width:${Math.max(0.6, (100 * v) / max)}%`}></i><em>${ms(v)}</em></span>`)}
    </div>
    <p class=${"verdict " + (faster ? "win" : "")}>${regex !== undefined ? `GPU ${versus(gpu, js)} than JSON.parse, ${versus(gpu, regex)} than a regular expression that checks nothing`
      : faster ? `GPU ${times(gpu, js)}× faster` : `JavaScript ${times(js, gpu)}× faster`}</p>
  </figure>`;
}

function Result({ row }) {
  const m = row.ms, gpuWork = row.stages ? Object.values(row.stages).reduce((a, b) => a + b, 0) : null;
  const max = Math.max(...Object.values(m));
  const what = row.name === "records" ? "shop listing" : row.name;
  return html`<section class="result" aria-live="polite">
    <h3>${mb(row.bytes)} of JSON <span>${what}, ${row.tokens.toLocaleString("en-US")} tokens</span></h3>
    ${m.gpuColumn !== undefined && html`<${Pair} title=${`Read every “${row.key}”`} note=${`${row.values.toLocaleString("en-US")} numbers into a Float64Array`} js=${m.jsonColumn} regex=${m.regexColumn} gpu=${m.gpuColumn} max=${max} />`}
    <${Pair} title="Check and index everything" note="a list of every value and bracket with its position (the tape, shown below)" js=${m.jsTape} gpu=${m.gpuTape} max=${max} />
    <${Pair} title="Build every JavaScript object" note="what JSON.parse returns; the GPU indexes, then JavaScript builds" js=${m.jsonParse} gpu=${m.gpuObjects} max=${max} />
    ${gpuWork !== null && html`<p class="fine">In one separate run, the shaders that check and index the document took ${ms(gpuWork)}. The GPU times above also include copying data both ways and waiting, and for objects, building them in JavaScript.</p>`}
    ${(!row.same || row.colSame === false) && html`<p class="bad" role="alert">The GPU’s answer differs from JavaScript’s here. That is a bug.</p>`}
  </section>`;
}

function Race({ gpu }) {
  const [size, setSize] = useState(4e6), [busy, setBusy] = useState(null), [rows, setRows] = useState([]), [err, setErr] = useState(null);
  const [over, setOver] = useState(false);
  const left = useRef([]);
  const start = (job, transfer = []) => {
    setErr(null); setBusy("Starting"); log("race", { size: job.size ?? job.bytes?.byteLength, name: job.name ?? "records" });
    worker.postMessage({ type: "race", ...job }, transfer);
  };
  const file = async (f) => { if (f && !busy) { left.current = []; const bytes = await f.arrayBuffer(); start({ bytes, name: f.name }, [bytes]); } };
  useEffect(() => {
    const on = ({ data: d }) => {
      if (d.type === "status") setBusy(d.text);
      if (d.type === "arm") setBusy("Timing " + ARMS[d.arm]);
      if (d.type === "failed" && d.job === "race") { left.current = []; setBusy(null); setErr(d.message); }
      if (d.type === "result") {
        setRows((r) => [d.row, ...r]);
        log("result", { ...d.row.ms, name: d.row.name === "records" ? "records" : "own file", bytes: d.row.bytes, tokens: d.row.tokens, same: d.row.same, colSame: d.row.colSame, stages: JSON.stringify(d.row.stages) });
        const next = left.current.shift();
        if (next) start({ size: next }); else setBusy(null);
      }
    };
    worker.addEventListener("message", on);
    return () => worker.removeEventListener("message", on);
  }, []);
  const off = busy || gpu.state === "none";
  return html`<section class=${"race" + (over ? " over" : "")} aria-labelledby="race-h"
      onDragOver=${(e) => { e.preventDefault(); setOver(true); }} onDragLeave=${() => setOver(false)}
      onDrop=${(e) => { e.preventDefault(); setOver(false); file(e.dataTransfer.files[0]); }}>
    <h2 id="race-h">Race it on this device</h2>
    <form onSubmit=${(e) => { e.preventDefault(); left.current = []; start({ size }); }}>
      <fieldset class="seg" disabled=${!!off}><legend>Size of the test document</legend>
        ${SIZES.map(([n, t]) => html`<label><input type="radio" name="size" value=${n} checked=${n === size} onChange=${() => setSize(n)} /><span>${t}</span></label>`)}
      </fieldset>
      <div class="acts">
        <button class="main" disabled=${!!off}>Race</button>
        <button type="button" disabled=${!!off} onClick=${() => { left.current = SIZES.slice(1).map((s) => s[0]); start({ size: SIZES[0][0] }); }}>Race every size</button>
        <label class=${"file" + (off ? " off" : "")}><input type="file" accept=".json,application/json" disabled=${!!off} onChange=${(e) => { file(e.target.files[0]); e.target.value = ""; }} /><span>Use my file</span></label>
      </div>
    </form>
    <p class="status" role="status">${busy ? html`<progress aria-label="Racing"></progress> ${busy}` : gpu.state === "none" ? "This browser has no WebGPU, so there is nothing to race. Try a current Chrome, Edge or Safari." : rows.length ? "" : "Files stay on your device."}</p>
    ${/swiftshader|llvmpipe|basic render/i.test(gpu.name ?? "") && html`<p class="soft">This browser is running WebGPU on the processor, without a graphics card, so the GPU bars here will be slow.</p>`}
    ${err && html`<p class="bad" role="alert">${err}</p>`}
    ${rows[0] && html`<${Result} row=${rows[0]} />`}
    ${rows.length > 1 && html`<details class="all" open><summary>All ${rows.length} runs</summary><div class="scroll"><table>
      <thead><tr><th>Document</th><th>One field, JSON.parse</th><th>One field, regex</th><th>One field, GPU</th><th>Index, JS</th><th>Index, GPU</th><th>Objects, JS</th><th>Objects, GPU</th></tr></thead>
      <tbody>${rows.map((r) => html`<tr><th>${mb(r.bytes)}${r.name === "records" ? "" : " " + r.name}</th>
        ${["jsonColumn", "regexColumn", "gpuColumn", "jsTape", "gpuTape", "jsonParse", "gpuObjects"].map((k) => html`<td>${r.ms[k] === undefined ? "–" : ms(r.ms[k])}</td>`)}</tr>`)}</tbody></table></div></details>`}
  </section>`;
}

const KIND = ["{", "[", "}", "]", "string", "scalar"], FLAG = { 1: "null", 2: "false", 3: "true", 4: "integer", 5: "decimal" };
const STATE = ["outside a string", "inside a string", "escaped"];
const SAMPLE = `["6\\"", 28, {"ok": true, "size": [1.5, -3e2]}]`;
function Tape({ gpu }) {
  const [text, setText] = useState(SAMPLE), [t, setT] = useState(null), [hot, setHot] = useState(null);
  useEffect(() => {
    const on = ({ data: d }) => { if (d.type === "tape") { setT(d); setHot(null); } };
    worker.addEventListener("message", on);
    return () => worker.removeEventListener("message", on);
  }, []);
  useEffect(() => { const id = setTimeout(() => worker.postMessage({ type: "tape", text: text.slice(0, 400) }), 120); return () => clearTimeout(id); }, [text]);
  const span = (i) => { const [a, b] = t.tokens[i], k = a >>> 29, s = a & 0x1fffffff; return [s, k < 4 ? s + 1 : b & 0x1fffffff]; };
  const dec = new TextDecoder(), range = hot === null || !t ? [0, 0] : span(hot);
  const show = (c) => (c === 32 ? "␣" : c === 10 ? "↵" : c < 32 ? "·" : c > 126 ? c.toString(16) : String.fromCharCode(c));
  return html`<section class="tape" aria-labelledby="tape-h">
    <h2 id="tape-h">See the tape</h2>
    <p>Type some JSON. Your GPU works out which bytes are inside a string, then writes the tape: one entry per value or bracket, with commas and colons checked and dropped.</p>
    <label class="field"><span>JSON, up to 400 characters</span><textarea rows="2" maxlength="400" spellcheck="false" autocapitalize="off" autocomplete="off" value=${text} onInput=${(e) => setText(e.target.value)}></textarea></label>
    ${t && html`
      <ol class="bytes" aria-label="Bytes and their string state">${Array.from(t.bytes, (c, i) => html`<li class=${`s${t.states[i]}${i >= range[0] && i < range[1] ? " hot" : ""}${t.error?.at === i ? " err" : ""}`} title=${`byte ${i}: ${STATE[t.states[i]]}`}>${show(c)}</li>`)}</ol>
      <p class="key"><span class="s0">outside</span><span class="s1">inside a string</span><span class="s2">escaped</span></p>
      ${t.error ? html`<p class="bad" role="alert">Not valid JSON: ${t.error.message}</p>` : html`
      <ol class="tokens" start="0" onPointerLeave=${() => setHot(null)}>${t.tokens.map(([a, b], i) => {
        const k = a >>> 29, [s, e] = span(i), f = b >>> 29;
        return html`<li key=${i} class=${hot === i ? "hot" : ""} onPointerEnter=${() => setHot(i)} onClick=${() => setHot(i)}>
          <b>${i}</b><code>${k < 4 ? KIND[k] : dec.decode(t.bytes.slice(s, e))}</code>
          <small>${k < 4 ? `pairs with ${b}` : k === 4 ? (f === 1 ? "key" : "string") : FLAG[f]}</small></li>`;
      })}</ol>`}`}
  </section>`;
}

function App() {
  const [gpu, setGpu] = useState({ state: "starting" });
  useEffect(() => {
    const on = ({ data: d }) => {
      if (d.type === "adapter") { setGpu({ state: "ready", name: d.name, maxBytes: d.maxBytes }); log("adapter", { name: d.name, maxBytes: d.maxBytes }); }
      if (d.type === "log") { try { relay[d.level]?.(d.msg); } catch {} }
      if (d.type === "failed") { try { relay.error(`${d.job}: ${d.message}`, { stack: d.stack }); } catch {} if (d.message === "no-webgpu") setGpu({ state: "none" }); }
    };
    worker.addEventListener("message", on);
    worker.addEventListener("error", (e) => { log("worker error", { message: e.message }); setGpu({ state: "none" }); });
    return () => worker.removeEventListener("message", on);
  }, []);
  return html`
    <header><h1>JSON on the GPU</h1>
      <p>A JSON parser written in WGSL, the language of WebGPU shaders. Thousands of threads each take a few bytes, and together they check the whole document and find every value in it.</p></header>
    <${Race} gpu=${gpu} />
    <${Tape} gpu=${gpu} />
    <section class="how" aria-labelledby="how-h"><h2 id="how-h">How it works</h2>
      <p>A comma means something different inside a string, and whether a byte is inside one depends on every byte before it. So each thread works out what its 128 bytes would do to a parser arriving in each possible state. Each answer is a small function, and these can be combined in any grouping. A tree of threads joins them all in a few steps, and then every thread knows its real state.</p>
      <p>The same trick counts tokens and brackets. Each closing bracket then finds its partner in a tree of nesting depths, and the last passes check the grammar, the numbers and the literals.</p>
      <p>The idea and the first step come from <a href="http://chunkofcoal.com/posts/gpu-json/">JSON Huang</a> on chunkofcoal.com. That series has one post so far, so the later steps here are a separate design and may differ from the author’s. <a href="https://github.com/oaustegard/experiments/tree/main/gpu-json">Code and measurements</a></p>
    </section>`;
}
render(html`<${App} />`, document.getElementById("app"));
