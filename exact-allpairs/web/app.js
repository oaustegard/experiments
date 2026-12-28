import { getDevice, exactGraph, referenceRows, setAgreement } from "./knn.js";

const R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/exact-allpairs";
const $ = (id) => document.getElementById(id);
const fmt = (x, n = 0) => x.toLocaleString("en-US", { maximumFractionDigits: n, minimumFractionDigits: n });
const SVG = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, parent = null) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
};

const state = { meta: null, labels: null, exact: null, approx: {}, dev: null, D: 768 };
const tip = Object.assign(document.createElement("div"), { className: "tip" });
document.body.appendChild(tip);
const showTip = (ev, text) => {
  tip.textContent = text;
  tip.style.cssText = `left:${Math.min(ev.clientX + 12, innerWidth - 190)}px;top:${ev.clientY - 34}px;opacity:1`;
};
const hideTip = () => { tip.style.opacity = 0; };

const say = (m) => { $("log").textContent += m + "\n"; relay.log(m); };

async function bytes(path, range) {
  const r = await fetch(`${R2}/${path}`, range ? { headers: { Range: `bytes=0-${range - 1}` } } : undefined);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

// ---------------------------------------------------------------- tables & charts

function armsTable(meta) {
  const a = meta.approx.arms;
  const rows = [
    ["fp32 (what the GPU just computed)", 3072, 1, 1, false],
    ["float16, 2 bytes a dimension", a.f16.bytes_per_vector, a.f16["recall@10"], a.f16.top1_exact, false],
    ["int8, 1 byte a dimension", a.int8.bytes_per_vector, a.int8["recall@10"], a.int8.top1_exact, false],
    ["remex 4-bit", a.remex4.bytes_per_vector, a.remex4["recall@10"], a.remex4.top1_exact, false],
    ["remex 2-bit — shipped", a.remex2.bytes_per_vector, a.remex2["recall@10"], a.remex2.top1_exact, true],
    ["remex 1-bit", a.remex1.bytes_per_vector, a.remex1["recall@10"], a.remex1.top1_exact, false],
  ];
  const t = document.createElement("table");
  t.innerHTML = `<thead><tr><th>Corpus stored as</th><th>Bytes<span class="w"> / post</span></th><th>recall@10</th><th>Top-1<span class="w"> exact</span></th></tr></thead><tbody>${
    rows.map(([n, b, r, t1, ship]) => `<tr class="${ship ? "shipped" : ""}"><td>${n}</td><td>${fmt(b)}</td><td>${r.toFixed(3)}</td><td>${t1.toFixed(3)}</td></tr>`).join("")}</tbody>`;
  $("arms").replaceChildren(t);
  return rows;
}

const narrow = () => (document.getElementById("armchart").clientWidth || 760) < 520;

function armChart(rows) {
  const nw = narrow();
  const W = nw ? 420 : 760, H = nw ? 300 : 260, m = nw ? { l: 42, r: 54, t: 14, b: 36 } : { l: 48, r: 96, t: 14, b: 38 };
  const pts = rows.map(([n, b, r]) => ({ n, b, r })).sort((p, q) => p.b - q.b);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "recall at 10 against bytes stored per post" });
  const x = (b) => m.l + (Math.log2(b) - Math.log2(100)) / (Math.log2(3072) - Math.log2(100)) * (W - m.l - m.r);
  const y = (r) => m.t + (1 - (r - 0.65) / 0.36) * (H - m.t - m.b);
  for (const g of [0.7, 0.8, 0.9, 1.0]) {
    el("line", { x1: m.l, x2: W - m.r, y1: y(g), y2: y(g), stroke: "var(--line)", "stroke-width": 1 }, svg);
    el("text", { x: m.l - 8, y: y(g) + 4, "text-anchor": "end", fill: "var(--text-secondary)", "font-size": nw ? 13 : 11 }, svg)
      .textContent = g.toFixed(2);
  }
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(p.b)},${y(p.r)}`).join(" ");
  el("path", { d: path, fill: "none", stroke: "var(--series-1)", "stroke-width": 2, "stroke-linejoin": "round" }, svg);
  for (const p of pts) {
    el("circle", { cx: x(p.b), cy: y(p.r), r: 5.5, fill: "var(--series-1)", stroke: "var(--surface-1)", "stroke-width": 2 }, svg);
    const hit = el("circle", { cx: x(p.b), cy: y(p.r), r: 16, fill: "transparent" }, svg);
    hit.addEventListener("pointerenter", (e) => showTip(e, `${p.n} — ${p.b} B, recall@10 ${p.r.toFixed(3)}`));
    hit.addEventListener("pointerleave", hideTip);
    el("text", { x: x(p.b) + (nw ? 8 : 10), y: y(p.r) + (p.b === 200 || p.b === 104 ? 19 : -11), fill: "var(--text-secondary)", "font-size": nw ? 13 : 11.5 }, svg)
      .textContent = p.n.replace(/,.*| \(.*/, "").replace(" — shipped", "");
  }
  for (const b of (nw ? [104, 392, 1536, 3072] : [104, 200, 392, 772, 1536, 3072])) {
    el("text", { x: x(b), y: H - 14, "text-anchor": "middle", fill: "var(--text-secondary)", "font-size": nw ? 13 : 11 }, svg)
      .textContent = `${b} B`;
  }
  $("armchart").replaceChildren(svg);
}

function histChart(h) {
  const nw = narrow();
  const W = nw ? 420 : 760, H = nw ? 250 : 230, m = { l: nw ? 20 : 46, r: 14, t: 12, b: 34 };
  const lo = 200, hi = 1900;                       // bins over [-1, 1]; the data lives well inside
  const keep = [];
  for (let i = lo; i < hi; i++) if (h.hist[i] > 0) keep.push(i);
  const x0 = Math.max(lo, keep[0] - 10), x1 = Math.min(hi, keep[keep.length - 1] + 10);
  const vals = h.hist.slice(x0, x1);
  const total = h.hist.reduce((a, b) => a + b, 0);
  const max = Math.max(...vals);
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "distribution of all pair similarities" });
  const px = (i) => m.l + (i - x0) / (x1 - x0) * (W - m.l - m.r);
  const bw = Math.max(0.7, (W - m.l - m.r) / vals.length - 0.4);
  const py = (v) => m.t + (1 - Math.sqrt(v / max)) * (H - m.t - m.b);
  vals.forEach((v, i) => {
    if (!v) return;
    const yy = py(v);
    el("rect", { x: px(x0 + i), y: yy, width: bw, height: H - m.b - yy, fill: "var(--series-1)", rx: 0.5 }, svg);
  });
  const band = el("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" }, svg);
  band.addEventListener("pointermove", (e) => {
    const r = band.getBoundingClientRect();
    const i = Math.round(x0 + (e.clientX - r.left) / r.width * (x1 - x0));
    const c = h.centres[Math.max(0, Math.min(h.centres.length - 1, i))];
    showTip(e, `cos ${c.toFixed(3)} — ${fmt(h.hist[i] || 0)} pairs (${((h.hist[i] || 0) / total * 100).toFixed(3)}%)`);
  });
  band.addEventListener("pointerleave", hideTip);
  el("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: "var(--line)" }, svg);
  for (let c = -0.2; c <= 1.001; c += 0.2) {
    const i = Math.round((c + 1) * h.centres.length / 2);
    if (i < x0 || i > x1) continue;
    el("text", { x: px(i), y: H - 14, "text-anchor": "middle", fill: "var(--text-secondary)", "font-size": nw ? 13 : 11 }, svg)
      .textContent = c.toFixed(1);
  }
  el("text", { x: m.l, y: m.t + 2, fill: "var(--text-secondary)", "font-size": nw ? 13 : 11 }, svg).textContent = "pair count (√ scale)";
  $("hist").replaceChildren(svg);
}

// ---------------------------------------------------------------- neighbours

function postUrl(row) {
  const [ai, rkey] = state.labels.rows[row] || [];
  if (rkey == null) return null;
  return `https://bsky.app/profile/${state.labels.authors[ai][0]}/post/${rkey}`;
}
const handle = (row) => (state.labels.authors[(state.labels.rows[row] || [0])[0]] || ["", "?"])[1];

function neighbours(row) {
  const k = 10, n = state.meta.n;
  row = Math.max(0, Math.min(n - 1, row | 0));
  const ex = Array.from(state.exact.idx.slice(row * k, row * k + k));
  const sc = Array.from(state.exact.score.slice(row * k, row * k + k));
  const ap = Array.from(state.approx.remex2.slice(row * k, row * k + k));
  const exSet = new Set(ex);
  const col = (title, ids, scores, mark) => {
    const d = document.createElement("div");
    d.className = "nbcol";
    d.innerHTML = `<h3>${title}</h3>` + ids.map((j, i) => {
      const missed = mark && !exSet.has(j);
      const u = postUrl(j);
      return `<div class="nbrow${missed ? " miss" : ""}"><code>${String(i + 1).padStart(2)}</code>` +
        `<a href="${u}" target="_blank" rel="noopener">@${handle(j)}</a>` +
        `<code>row ${j}${scores ? ` · ${scores[i].toFixed(4)}` : ""}</code>` +
        (missed ? `<span class="flag">not in exact top-10</span>` : "") + "</div>";
    }).join("");
    return d;
  };
  const agree = setAgreement(ex, ap, k);
  const head = document.createElement("p");
  head.className = "note";
  head.innerHTML = `Row ${row} — <a href="${postUrl(row)}" target="_blank" rel="noopener">@${handle(row)}'s post</a>. ` +
    `The 2-bit index agrees with ${(agree * 10).toFixed(0)} of the 10 exact neighbours.`;
  $("nb").replaceChildren(head, col("Exact fp32", ex, sc, false), col("remex 2-bit (shipped)", ap, null, true));
}

// ---------------------------------------------------------------- the run

async function run() {
  const n = +$("size").value, k = +$("k").value, d = state.D;
  $("run").disabled = true;
  $("stats").hidden = true; $("verify").hidden = true;
  document.querySelector(".bar").hidden = false;
  $("log").textContent = "";
  try {
    say(`fetching ${fmt(n)} x ${d} fp32 vectors (${fmt(n * d * 4 / 1e6, 1)} MB)…`);
    const t0 = performance.now();
    const raw = await bytes("vecs.f32.bin", n * d * 4);
    const vecs = new Float32Array(raw.buffer, 0, n * d);
    say(`downloaded in ${fmt((performance.now() - t0) / 1000, 1)} s`);

    const { device, label } = state.dev;
    const win = +(new URLSearchParams(location.search).get("win") || 0);
    const r = await exactGraph(device, vecs, {
      n, d, k, tileRows: 256, maxWindowRows: win,
      onProgress: (f) => { $("fill").style.width = `${(f * 100).toFixed(1)}%`; },
    });
    const macs = n * n * d;
    say(`${r.windows} corpus window(s) of ${fmt(r.winRows)} rows, ${fmt(r.tileRows)} queries a tile, ` +
        `workgroup ${r.wg} lanes using ${fmt(r.sharedBytes)} B of shared memory`);
    $("stats").hidden = false;
    $("stats").innerHTML = [
      [`${fmt(r.ms / 1000, 2)} s`, "GPU time"],
      [`${fmt(macs / (r.ms / 1000) / 1e9, macs / (r.ms / 1000) < 1e10 ? 1 : 0)}`, "G mult-adds / s"],
      [fmt(n * (n - 1) / 2), "pairs scored"],
      [`${fmt(n * n * 4 / 1e9, 1)} GB`, "matrix never stored"],
      [label.slice(0, 22), "adapter"],
    ].map(([b, s]) => `<div class="tile"><b>${b}</b><span>${s}</span></div>`).join("");

    // the check: a float64 reference computed here, in JS, for a few rows
    say("checking rows against a float64 reference in JS…");
    const rows = Array.from({ length: 8 }, () => Math.floor(Math.random() * n));
    const ref = referenceRows(vecs, { n, d, k, rows });
    let agree = 0, maxErr = 0;
    for (const { row, idx, score } of ref) {
      agree += setAgreement(idx, Array.from(r.idx.slice(row * k, row * k + k)), k);
      for (let i = 0; i < k; i++) maxErr = Math.max(maxErr, Math.abs(score[i] - r.score[row * k + i]));
    }
    agree /= ref.length;
    let msg = `<b>${(agree * 100).toFixed(1)}%</b> of the top-${k} rows agree with a float64 reference computed in JavaScript on ${ref.length} random rows (largest score difference ${maxErr.toExponential(1)}).`;
    let bad = agree < 0.98;

    if (n === state.meta.n) {                       // the whole corpus: compare with the stored graph
      let tot = 0;
      for (let row = 0; row < n; row++) tot += setAgreement(
        Array.from(state.exact.idx.slice(row * 10, row * 10 + k)),
        Array.from(r.idx.slice(row * k, row * k + k)), Math.min(k, 10));
      const full = tot / n;
      msg += ` Against the whole graph computed by numpy on four CPU cores: <b>${(full * 100).toFixed(2)}%</b> of ${fmt(n * Math.min(k, 10))} neighbour slots match.`;
      bad = bad || full < 0.98;
    }
    $("verify").hidden = false;
    $("verify").className = "verify" + (bad ? " bad" : "");
    $("verify").innerHTML = msg;
    relay.log(`exact graph n=${n} k=${k} ${r.ms.toFixed(0)} ms agree=${agree.toFixed(4)}`);
  } catch (e) {
    say(`failed: ${e.message}`);
    relay.error(String(e));
  } finally {
    $("run").disabled = false;
    document.querySelector(".bar").hidden = true;
  }
}

// ---------------------------------------------------------------- boot

(async function init() {
  try {
    state.dev = await getDevice();
    $("gpu-status").textContent = `WebGPU ready — ${state.dev.label}. Largest storage binding ${fmt(state.dev.device.limits.maxStorageBufferBindingSize / 1048576)} MiB, so the corpus is read in windows that fit it.`;
    $("run").disabled = false;
  } catch (e) {
    $("gpu-status").textContent = e.message + " The measurements below were computed elsewhere and still load.";
  }
  $("run").addEventListener("click", run);

  // The graphs and the post table are 8 MB; they wait until the neighbour section is on screen.
  let graphs = null;
  const loadGraphs = () => (graphs ||= Promise.all([
    fetch(`${R2}/labels.json`).then((r) => r.json()),
    bytes("exact_idx.u32.bin"), bytes("exact_score.f32.bin"), bytes("approx_remex2_idx.u32.bin"),
  ]).then(([lab, ei, es, a2]) => {
    state.labels = lab;
    state.exact = { idx: new Uint32Array(ei.buffer), score: new Float32Array(es.buffer) };
    state.approx.remex2 = new Uint32Array(a2.buffer);
  }));
  const show = async (row) => { $("nb").textContent = "loading the graphs…"; await loadGraphs(); neighbours(row); };
  $("row").addEventListener("change", () => show(+$("row").value));
  $("rand").addEventListener("click", () => { $("row").value = Math.floor(Math.random() * state.meta.n); show(+$("row").value); });
  new IntersectionObserver((es, o) => {
    if (es.some((e) => e.isIntersecting)) { o.disconnect(); show(+$("row").value); }
  }, { rootMargin: "300px" }).observe($("nb").parentElement);


  const meta = await (await fetch(`${R2}/meta.json`)).json();
  state.meta = meta;
  state.D = meta.d;
  armChart(armsTable(meta));
  $("row").max = meta.n - 1;
  const p = meta.pairs;
  $("histnote").textContent =
    `Median pair 0.580, 99th percentile 0.687, and only ${p.edges_above_tau} pairs out of ${fmt(p.pairs)} reach 0.90. ` +
    `Almost every pair of these posts scores between 0.5 and 0.73: the ranking signal lives in a band a quarter wide, ` +
    `which is why two bits a dimension cost as much recall as they do.`;
  const hist = await (await fetch(`${R2}/hist.json`)).json();
  histChart(hist);
  let wide = narrow();
  addEventListener("resize", () => {
    if (narrow() === wide) return;
    wide = narrow();
    armChart(armsTable(state.meta));
    histChart(hist);
  });

})();
