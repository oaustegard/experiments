import { load, K } from "./graph.js";

const $ = (id) => document.getElementById(id);
const SVG = "http://www.w3.org/2000/svg";
const fmt = (x, n = 0) => x.toLocaleString("en-US", { maximumFractionDigits: n, minimumFractionDigits: n });
const el = (tag, attrs = {}, parent = null) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.appendChild(e);
  return e;
};
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const state = { c: null, a: null, b: null, which: "mutual" };

// ---------------------------------------------------------------- cards

function postHTML(row, { mark = "" } = {}) {
  const c = state.c;
  const t = c.text(row);
  const u = c.url(row);
  const who = u
    ? `<span class="who"><a href="${u}" target="_blank" rel="noopener">@${esc(c.handle(row))}</a> · row ${row}</span>`
    : `<span class="who">@${esc(c.handle(row))} · row ${row}</span>`;
  let body = t ? esc(t) : "this post has been deleted — only its vector is left";
  if (t && mark.length > 1) {
    const i = t.toLowerCase().indexOf(mark.toLowerCase());
    if (i >= 0) body = esc(t.slice(0, i)) + `<span class="mark">${esc(t.slice(i, i + mark.length))}</span>` + esc(t.slice(i + mark.length));
  }
  return { who, body, gone: !t };
}

function fillEnd(which) {
  const row = state[which];
  const box = $(which === "a" ? "end-a" : "end-b");
  if (row == null) { box.textContent = "nothing picked"; return; }
  const p = postHTML(row);
  box.innerHTML = p.who + `<div class="body${p.gone ? " gone" : ""}">${p.body}</div>`;
}

function hitButton(row, { mark = "", far = null } = {}) {
  const p = postHTML(row, { mark });
  const b = document.createElement("button");
  b.className = "hit";
  b.type = "button";
  b.innerHTML = (far == null ? "" : `<span class="far">${far.toFixed(3)}</span>`) + p.who +
    `<span class="body${p.gone ? " gone" : ""}">${p.body}</span>`;
  b.addEventListener("click", (ev) => {
    if (ev.target.closest("a")) return;
    const want = document.querySelector('input[name=target]:checked')?.value || "a";
    state[want] = row;
    fillEnd(want);
    walk();
  });
  return b;
}

// ---------------------------------------------------------------- the walk

function walk() {
  const { c, a, b, which } = state;
  if (a == null || b == null) { $("walkpanel").hidden = true; return; }
  $("walkpanel").hidden = false;
  const t0 = performance.now();
  const p = c.path(a, b, which);
  const ms = performance.now() - t0;
  const chain = $("chain");
  chain.replaceChildren();

  if (!p) {
    const comp = c.comp(which);
    const sa = comp.sizes[comp.label[a]], sb = comp.sizes[comp.label[b]];
    $("walk-status").innerHTML = `<span class="nopath">No path.</span> These two posts are in ` +
      `different pieces of the graph — one in a piece of ${fmt(sa)} post${sa === 1 ? "" : "s"}, the other in ` +
      `a piece of ${fmt(sb)}. In the mutual reading ${fmt(c.n - c.mutualComp.giantSize)} of the ` +
      `${fmt(c.n)} rows sit outside the main body of the corpus, so about a quarter of blind pairs end here. ` +
      `Roll again, or switch to the union graph.`;
    relay.log(`no path ${a}->${b} (${which})`);
    return;
  }

  let worst = 1, best = 0, sum = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    const s = c.cos(p[i], p[i + 1]);
    sum += s; worst = Math.min(worst, s); best = Math.max(best, s);
  }
  const hops = p.length - 1;
  $("walk-status").textContent = hops === 0
    ? "Same post at both ends."
    : `${hops} hop${hops === 1 ? "" : "s"}, found in ${ms.toFixed(1)} ms. ` +
      `Mean cosine on a step ${(sum / hops).toFixed(3)}, weakest ${worst.toFixed(3)}.`;

  p.forEach((row, i) => {
    const step = document.createElement("div");
    step.className = "step" + (i === 0 || i === p.length - 1 ? " endpoint" : "");
    const q = postHTML(row);
    const link = i + 1 < p.length
      ? `<div class="link">↓ cosine <b>${c.cos(row, p[i + 1]).toFixed(3)}</b></div>` : "";
    step.innerHTML = `<div class="rail"><div class="dot"></div></div>` +
      `<div class="post">${q.who}<div class="body${q.gone ? " gone" : ""}">${q.body}</div>${link}</div>`;
    chain.appendChild(step);
  });
  relay.log(`walk ${a}->${b} (${which}) ${hops} hops in ${ms.toFixed(1)} ms`);
}

function roll() {
  const c = state.c;
  state.a = c.pick(state.which);
  do { state.b = c.pick(state.which); } while (state.b === state.a);
  fillEnd("a"); fillEnd("b");
  walk();
}

// ---------------------------------------------------------------- the hop chart

function hopChart() {
  const m = state.c.meta;
  if (!m) { $("stats").hidden = true; return; }
  const hd = m.hop_distance;
  const frac = hd.hop_fraction;
  const ds = Object.keys(frac).map(Number).sort((x, y) => x - y);
  const nullFrac = m.null_rewire.arms.degree_preserving_null.hop_fraction;
  const unionFrac = m.walk_graphs.arms.union.hop_fraction;
  const maxShown = 20;
  const keep = ds.filter((d) => d <= maxShown);
  const top = Math.max(...keep.map((d) => frac[d] || 0), ...keep.map((d) => nullFrac[d] || 0), ...keep.map((d) => unionFrac[d] || 0));

  const narrow = (document.getElementById("hopchart").clientWidth || 740) < 520;
  const W = narrow ? 420 : 740, H = narrow ? 360 : 318;
  const pad = { l: narrow ? 42 : 46, r: 10, t: 14, b: narrow ? 116 : 102 };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img",
    "aria-label": "how many hops apart two posts are, in the mutual graph, the union graph and a degree-matched random graph" });
  const x = (d) => pad.l + ((d - 1) / (maxShown - 1)) * (W - pad.l - pad.r);
  const y = (f) => pad.t + (1 - f / top) * (H - pad.t - pad.b);
  const gstep = top > 0.4 ? 0.1 : 0.05;
  for (let g = 0; g <= top + 1e-9; g += gstep) {
    el("line", { x1: pad.l, x2: W - pad.r, y1: y(g), y2: y(g), stroke: "var(--line)", "stroke-width": 1 }, svg);
    el("text", { x: pad.l - 6, y: y(g) + 4, "text-anchor": "end", fill: "var(--text-secondary)", "font-size": narrow ? 12 : 11 }, svg)
      .textContent = `${Math.round(g * 100)}%`;
  }
  const series = [
    ["mutual — what this page walks", frac, "var(--series-2)", 2.6],
    ["union — either picks the other", unionFrac, "var(--series-1)", 1.8],
    ["same degrees, rewired at random", nullFrac, "var(--text-secondary)", 1.4],
  ];
  for (const [, f, colour, w] of series) {
    const pts = keep.map((d) => `${x(d)},${y(f[d] || 0)}`).join(" ");
    el("polyline", { points: pts, fill: "none", stroke: colour, "stroke-width": w, "stroke-linejoin": "round" }, svg);
  }
  for (let d = 2; d <= maxShown; d += narrow ? 4 : 2) {
    el("text", { x: x(d), y: H - pad.b + 16, "text-anchor": "middle", fill: "var(--text-secondary)", "font-size": narrow ? 12 : 11 }, svg)
      .textContent = d;
  }
  el("text", { x: (pad.l + W - pad.r) / 2, y: H - pad.b + (narrow ? 36 : 34), "text-anchor": "middle",
    fill: "var(--text-secondary)", "font-size": narrow ? 12 : 11 }, svg).textContent = "hops apart";
  series.forEach(([name, , colour], i) => {
    const yy = H - pad.b + (narrow ? 54 : 50) + i * (narrow ? 17 : 15);
    el("line", { x1: pad.l, x2: pad.l + 16, y1: yy - 4, y2: yy - 4, stroke: colour, "stroke-width": 2.8 }, svg);
    el("text", { x: pad.l + 23, y: yy, fill: "var(--text-secondary)", "font-size": narrow ? 12.5 : 11.5 }, svg)
      .textContent = name;
  });
  $("hopchart").replaceChildren(svg);

  $("hopnote").textContent =
    `Measured over every one of the ${fmt(hd.ordered_pairs_counted)} ordered pairs inside the mutual graph's ` +
    `main body — one breadth-first search from each of its ${fmt(hd.giant_component)} posts. Median ` +
    `${hd.median_hops}, mean ${hd.mean_hops.toFixed(2)}, and the two furthest-apart posts are ` +
    `${hd.diameter_giant} hops from each other. Rewiring the same posts to the same number of neighbours each, ` +
    `at random, brings the median down to ${m.null_rewire.arms.degree_preserving_null.median_hops}: the geometry ` +
    `is worth ${(hd.median_hops / m.null_rewire.arms.degree_preserving_null.median_hops).toFixed(2)}× on the median, ` +
    `and the rest of the distance is just that a post has few mutual neighbours.`;

  const g = state.c.meta.walk_graphs.arms;
  const rows = [
    ["mutual", "both pick each other", g.mutual],
    ["union", "either picks the other", g.union],
  ];
  const t = document.createElement("table");
  t.innerHTML = `<thead><tr><th>Edge rule</th><th class="wide">Edges</th>` +
    `<th class="wide">Degree</th><th>Body</th><th>Hops</th><th>No path</th></tr></thead><tbody>${
    rows.map(([k, how, r]) => `<tr class="${k === state.which ? "here" : ""}">` +
      `<td><b>${k}</b> — ${how}</td><td class="wide">${fmt(r.edges)}</td>` +
      `<td class="wide">${r.mean_degree_giant.toFixed(1)}</td>` +
      `<td>${(100 * r.giant_fraction).toFixed(1)}%</td><td>${r.median_hops}</td>` +
      `<td>${(r.p_random_corpus_pair_unreachable * 100).toFixed(1)}%</td></tr>`).join("")}</tbody>`;
  $("graphtable").replaceChildren(t);
  $("stats").hidden = false;
}

// ---------------------------------------------------------------- boot

async function main() {
  const steps = { graph: "the graph (2.2 MB)", text: "the posts (3.5 MB)", build: "building the adjacency" };
  let shown = "";
  try {
    const c = await load((what, got, total) => {
      if (what !== shown) { shown = what; $("load-status").textContent = `fetching ${steps[what]}…`; }
      const f = total ? got / total : 0;
      const base = what === "graph" ? 0 : what === "text" ? 0.25 : 0.85;
      const span = what === "graph" ? 0.25 : what === "text" ? 0.6 : 0.15;
      $("fill").style.width = `${((base + span * f) * 100).toFixed(1)}%`;
      if (what === "build") $("load-status").textContent = steps.build + "…";
    });
    state.c = c;
    $("fill").style.width = "100%";
    $("loader").hidden = true;
    $("picker").hidden = false;
    relay.log(`graph ready n=${c.n} mutual=${c.mutual.edges} union=${c.union.edges} giant=${c.mutualComp.giantSize}`);

    $("pick-note").textContent =
      `${fmt(c.n)} posts. The mutual graph has ${fmt(c.mutual.edges)} edges and holds ` +
      `${fmt(c.mutualComp.giantSize)} of them (${(100 * c.mutualComp.giantSize / c.n).toFixed(1)}%) in one ` +
      `connected body; the random pair button draws from that body, so it always finds a path. ` +
      `Search can land on any row, including the islands.`;

    $("roll").addEventListener("click", roll);
    $("swap").addEventListener("click", () => {
      [state.a, state.b] = [state.b, state.a];
      fillEnd("a"); fillEnd("b"); walk();
    });
    $("which").addEventListener("change", (e) => {
      state.which = e.target.value;
      walk();
      if (c.meta) hopChart();
    });
    let timer = 0;
    $("q").addEventListener("input", (e) => {
      clearTimeout(timer);
      const term = e.target.value;
      timer = setTimeout(() => {
        const hits = term.trim().length > 1 ? c.search(term) : [];
        $("hits").replaceChildren(...hits.map((r) => hitButton(r, { mark: term.trim() })));
        if (term.trim().length > 1 && !hits.length) {
          const none = document.createElement("p");
          none.className = "note";
          none.textContent = `Nothing in the corpus holds “${term.trim()}”.`;
          $("hits").replaceChildren(none);
        }
      }, 140);
    });

    roll();
    $("lonely-list").replaceChildren(...c.loneliest(40).map((r) => hitButton(r, { far: c.score[r * K + K - 1] })));
    const la = c.meta?.lonely_alttext;
    if (la) {
      const L = la.arms.loneliest, R = la.arms.random;
      $("lonely-note").textContent =
        `They are mostly descriptions of pictures. ${(100 * L.has_alt_text_fraction).toFixed(0)}% of the ` +
        `${la.count} loneliest rows carry image alt text (${L.fetched} of them still fetch), against ` +
        `${(100 * R.has_alt_text_fraction).toFixed(0)}% of ${R.fetched} drawn at random, and ` +
        `${(100 * L.mostly_alt_text_fraction).toFixed(0)}% of them are more alt text than post. A corpus of ` +
        `people arguing about AI has little to put beside a careful description of a hummingbird, so this ` +
        `ranking surfaces a change of register rather than an unusual idea.`;
    }
    $("lonely").hidden = false;
    hopChart();
    addEventListener("resize", () => { if (state.c?.meta) hopChart(); }, { passive: true });
  } catch (e) {
    $("load-status").innerHTML = `<span class="nopath">${esc(String(e.message || e))}</span>`;
    relay.error(String(e));
    throw e;
  }
}

main();
