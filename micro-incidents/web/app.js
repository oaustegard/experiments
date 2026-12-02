import { h, render } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import htm from "htm";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "ui-sdk/segmented-control.js";
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger } from "ui-sdk/accordion.js";
import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from "ui-sdk/number-input.js";

const html = htm.bind(h);
const relay = window.relay || { log() {} };

const CATS = {
  compromise: { label: "Compromise", note: "an attacker gets in, or would have" },
  outage: { label: "Outage", note: "something stops working" },
  data_loss: { label: "Data loss", note: "data is lost, leaked or wrong" },
  baseline: { label: "Whole company", note: "a significant incident of any kind" },
};

// ---------- formatting ----------
function sig(v, n = 2) {
  if (v === 0) return "0";
  const d = Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(v))));
  return Number(v.toFixed(Math.min(d, 6))).toLocaleString("en-US", { maximumFractionDigits: Math.min(d, 6) });
}
function fmtMicro(v) {
  if (v == null) return "–";
  if (v >= 1e6) return "1,000,000";
  if (v >= 100) return Math.round(Number(v.toPrecision(2))).toLocaleString("en-US");
  return sig(v, 2);
}
function fmtOneIn(p) {
  if (!p) return "–";
  const n = 1 / p;
  if (n < 1.05) return "near certain";
  if (n < 10) return `1 in ${sig(n, 2)}`;
  return `1 in ${Math.round(Number(n.toPrecision(2))).toLocaleString("en-US")}`;
}
function fmtCount(n) {
  if (n == null) return "–";
  return Number(n).toLocaleString("en-US", { maximumFractionDigits: 3 });
}
function fmtDays(d) {
  if (d == null) return "–";
  if (d < 0.01) return `${sig(d * 24 * 60, 2)} minutes`;
  if (d < 1) return `${sig(d * 24, 2)} hours`;
  if (d < 365) return `${sig(d, 2)} days`;
  return `${sig(d / 365, 2)} years`;
}
function fmtPct(p) {
  if (p >= 0.9995) return "over 99.9%";
  if (p < 0.0001) return `${sig(p * 100, 2)}%`;
  return `${sig(p * 100, 2)}%`;
}

// ---------- scale ----------
function useScale(rows, perDay) {
  return useMemo(() => {
    let lo = Infinity, hi = 0;
    for (const r of rows) {
      const v = value(r, perDay);
      const l = v.low > 0 ? v.low : v.mid;
      if (l > 0) lo = Math.min(lo, l);
      hi = Math.max(hi, v.high, v.mid);
    }
    const a = Math.floor(Math.log10(lo || 1e-3));
    const b = Math.min(6, Math.ceil(Math.log10(hi || 1e6)));
    const x = (v) => {
      if (!(v > 0)) return 0;
      const t = (Math.log10(v) - a) / (b - a);
      return Math.max(0, Math.min(1, t)) * 100;
    };
    const ticks = [];
    for (let e = a; e <= b; e++) ticks.push(e);
    return { a, b, x, ticks };
  }, [rows, perDay]);
}
function value(r, perDay) {
  if (perDay && r.duration_days && r.duration_days !== 1) {
    return { mid: r.micro_per_day, low: r.micro_per_day_low, high: r.micro_per_day_high, unit: "per day", converted: true };
  }
  return { mid: r.micro, low: r.micro_low, high: r.micro_high, unit: r.exposure_unit, converted: false };
}
const SUP = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
function tickLabel(e) {
  if (e >= 6) return "1M";
  if (e >= 3) return `${Math.pow(10, e - 3)}k`;
  if (e >= -2) return String(Math.pow(10, e));
  return "10" + String(e).split("").map((c) => SUP[c]).join("");
}

// ---------- pieces ----------
function Segmented({ label, value: v, onChange, items }) {
  return html`<${SegmentedControl} aria-label=${label} value=${v}
      onValueChange=${(next) => next != null && onChange(next)}>
    <${SegmentedControlIndicator} />
    ${items.map(([val, text]) => html`<${SegmentedControlItem} key=${val} value=${val}>${text}</${SegmentedControlItem}>`)}
  </${SegmentedControl}>`;
}

function Axis({ scale, baselineDay }) {
  return html`<div class="axis" aria-hidden="true">
    <div class="axis-label">micro-incidents</div>
    <div class="axis-track">
      ${scale.ticks.filter((e) => e % 2 === 0).map((e) => html`<span class="tick" style=${`left:${scale.x(Math.pow(10, e))}%`}>${tickLabel(e)}</span>`)}
      ${baselineDay ? html`<span class="tick tick-base" style=${`left:${scale.x(baselineDay)}%`}>1 company-day</span>` : null}
    </div>
  </div>`;
}

function Bar({ r, scale, perDay }) {
  const v = value(r, perDay);
  const lo = scale.x(v.low > 0 ? v.low : Math.pow(10, scale.a));
  const hi = scale.x(v.high);
  const mid = scale.x(v.mid);
  return html`<span class="bar" aria-hidden="true">
    ${scale.ticks.map((e) => html`<i class="grid" style=${`left:${scale.x(Math.pow(10, e))}%`}></i>`)}
    <i class="whisker" style=${`left:${lo}%;width:${Math.max(0.6, hi - lo)}%`}></i>
    <i class="dot" style=${`left:${mid}%`}></i>
  </span>`;
}

function Calculator({ r }) {
  const [n, setN] = useState(r.calc_default || 100);
  const p = r.p;
  const atLeast = n > 0 ? -Math.expm1(n * Math.log1p(-Math.min(p, 0.999999999))) : 0;
  return html`<div class="calc">
    <label class="calc-label" for=${`calc-${r.id}`}>Times you do this</label>
    <${NumberInput} value=${n} min=${1} max=${1e9} step=${1} largeStep=${100}
        onValueChange=${(x) => { if (x != null) { setN(x); } }}
        onValueCommit=${(x) => relay.log("calc", { id: r.id, n: x })}>
      <${NumberInputGroup}>
        <${NumberInputDecrement} aria-label="Fewer">−</${NumberInputDecrement}>
        <${NumberInputControl} id=${`calc-${r.id}`} />
        <${NumberInputIncrement} aria-label="More">+</${NumberInputIncrement}>
      </${NumberInputGroup}>
    </${NumberInput}>
    <p class="calc-out">
      Chance of at least one: <strong>${fmtPct(atLeast)}</strong>.
      Expected count: <strong>${sig(n * p, 2)}</strong>.
      ${r.calc_hint ? html`<span class="calc-hint">${r.calc_hint}</span>` : null}
    </p>
  </div>`;
}

function Detail({ r, baseline }) {
  const counted = r.events != null && r.exposures;
  return html`<div class="detail">
    <p class="hook">${r.hook}</p>
    <dl class="facts">
      <div><dt>What counts</dt><dd>${r.endpoint}</dd></div>
      <div><dt>Exposure</dt><dd>${r.exposure}</dd></div>
      <div><dt>Numbers</dt><dd class="mono">${counted
        ? html`${fmtCount(r.events)} ÷ ${fmtCount(r.exposures)}`
        : html`rate ${sig(r.rate * 100, 3)}%${r.sample ? html` from a sample of ${fmtCount(r.sample)}` : " (no sample size given)"}`}</dd></div>
      <div><dt>Micro-incidents</dt><dd class="mono">${fmtMicro(r.micro)} <span class="range">(90% range ${fmtMicro(r.micro_low)}–${fmtMicro(r.micro_high)})</span></dd></div>
      <div><dt>Odds</dt><dd class="mono">${fmtOneIn(r.p)}</dd></div>
      ${r.micro_per_day != null && r.duration_days !== 1 ? html`<div><dt>Per day</dt><dd class="mono">${fmtMicro(r.micro_per_day)}</dd></div>` : null}
      <div><dt>Company-days</dt><dd>${r.category === "baseline" && r.id === baseline.id ? "this row is the yardstick" : html`the same risk as ${fmtDays(r.company_days)} of being an ordinary company`}</dd></div>
      <div><dt>Who</dt><dd>${r.population}${r.period ? `, ${r.period}` : ""}</dd></div>
      <div><dt>Confidence</dt><dd>${r.confidence}${r.k_reason ? `: ${r.k_reason}` : ""} <span class="range">(model-doubt factor k = ${sig(r.k, 2)})</span></dd></div>
      ${r.caveat ? html`<div><dt>Caveat</dt><dd>${r.caveat}</dd></div>` : null}
    </dl>
    <blockquote class="quote">
      ${r.quote_kind === "paraphrase" ? html`<p class="qk">Paraphrased from the source</p>` : null}
      <p>${r.quote}</p>
      <footer><a href=${r.source_url} target="_blank" rel="noopener">${r.source_name || r.source_url}</a></footer>
    </blockquote>
    <${Calculator} r=${r} />
  </div>`;
}

function Ladder({ rows, perDay, baseline }) {
  const scale = useScale(rows, perDay);
  const [open, setOpen] = useState([]);
  return html`<div class="ladder">
    <${Axis} scale=${scale} baselineDay=${baseline.micro_per_day} />
    <${Accordion} multiple value=${open} onValueChange=${(v) => { setOpen(v); relay.log("open", { rows: v }); }}>
      ${rows.map((r) => {
        const v = value(r, perDay);
        return html`<${AccordionItem} key=${r.id} value=${r.id} class=${`row cat-${r.category}`}>
          <${AccordionHeader} render=${html`<h3 />`}>
            <${AccordionTrigger} class="row-trigger">
              <span class="row-text">
                <span class="row-title">${r.title}</span>
                <span class="row-sub"><span class="chip">${CATS[r.category].label}</span>${v.unit}${v.converted ? " (converted)" : ""}</span>
              </span>
              <${Bar} r=${r} scale=${scale} perDay=${perDay} />
              <span class="row-val mono">${fmtMicro(v.mid)}</span>
            </${AccordionTrigger}>
          </${AccordionHeader}>
          <${AccordionPanel} class="row-panel"><${Detail} r=${r} baseline=${baseline} /></${AccordionPanel}>
        </${AccordionItem}>`;
      })}
    </${Accordion}>
  </div>`;
}

function App({ data }) {
  const [cat, setCat] = useState("all");
  const [mode, setMode] = useState("measured");
  const perDay = mode === "day";
  const base = data.baseline;
  const rows = useMemo(() => {
    const list = data.rows.filter((r) => cat === "all" || r.category === cat);
    const key = (r) => value(r, perDay).mid;
    return list.slice().sort((a, b) => key(a) - key(b));
  }, [cat, perDay]);
  const counts = useMemo(() => {
    const c = { all: data.rows.length };
    for (const r of data.rows) c[r.category] = (c[r.category] || 0) + 1;
    return c;
  }, []);
  const featured = data.rows.filter((r) => r.featured).slice(0, 3);

  return html`
  <header class="masthead"><div class="wrap">
    <p class="eyebrow">Enterprise IT risk, per exposure</p>
    <h1>Micro-incidents</h1>
    <p class="dek">How likely is this to break your company?</p>
    <p class="lede">A <strong>micro-incident</strong> is a one-in-a-million chance that something goes wrong:
      an attacker gets in, a system goes down, or data is lost or leaked. It borrows the shape of the <a href="https://en.wikipedia.org/wiki/Micromort" target="_blank" rel="noopener">micromort</a>,
      the one-in-a-million chance of death.
      Every number below is a published count of bad outcomes divided by a published count of exposures.</p>
    <div class="yardstick">
      <div class="ys-num mono">${fmtMicro(base.micro_per_day)}</div>
      <div class="ys-text">micro-incidents a day is the risk of simply being an ordinary company: ${base.label}.
        Each row also says how many of those <em>company-days</em> it equals.</div>
    </div>
    ${featured.length ? html`<ul class="featured">
      ${featured.map((r) => html`<li><span class="mono">${fmtMicro(r.micro)}</span> ${r.title}</li>`)}
    </ul>` : null}
  </div></header>

  <main class="wrap">
    <section aria-labelledby="numbers">
      <div class="section-head">
        <h2 id="numbers">All the numbers</h2>
        <p class="caption">Dot: best estimate. Line: 90% range. Log scale: each gridline is ten times the last. Open a row for its source and a calculator.</p>
      </div>
      <div class="controls">
        <${Segmented} label="Kind of incident" value=${cat} onChange=${(v) => { setCat(v); relay.log("filter", { cat: v }); }}
          items=${[["all", `All ${counts.all}`], ["compromise", "Compromise"], ["outage", "Outage"], ["data_loss", "Data loss"], ["baseline", "Whole company"]]} />
        <${Segmented} label="Time-based rows" value=${mode} onChange=${(v) => { setMode(v); relay.log("mode", { mode: v }); }}
          items=${[["measured", "As measured"], ["day", "Per day"]]} />
      </div>
      ${perDay ? html`<p class="note">Rows measured over a period (a drive-year, a company-year) are converted to the chance on one day. Rows counted per event (one email, one commit) are unchanged.</p>` : null}
      <${Ladder} rows=${rows} perDay=${perDay} baseline=${base} />
    </section>

    <section class="how" aria-labelledby="how">
      <h2 id="how">How this works</h2>
      <h3>The unit</h3>
      <p>Micro-incidents = 1,000,000 × incidents ÷ exposures. An exposure is one unit of the thing you do: one email that reaches an inbox, one hard drive running for a day, one deployment, one company running for a year. Each row states what counts as the incident, because the sources do not agree on one definition. A row marked Compromise counts an attacker getting in (or a user handing over what would let them in); Outage counts a failure that stops a system; Data loss counts data that is destroyed, exposed or wrong. Compare rows across kinds with care: a misdirected email and a ransomware attack are both incidents, and they are not the same size.</p>
      <h3>The 90% range</h3>
      <p>Where a source gives counts, the range starts from an exact binomial (Clopper–Pearson) interval on incidents ÷ exposures, so a row built on 4 failures gets a wide range and one built on 4,000 gets a narrow one. That interval is then widened by a model-doubt factor <span class="mono">k</span>, applied to the odds so the range never passes certainty: for small risks this divides the low end by <span class="mono">k</span> and multiplies the high end by it. Usually <span class="mono">k</span> is 1.5 for a count from a paper or regulator, 2 for vendor telemetry with a stated method, and 3 for surveys and self-reported numbers; a design target with no observed failures gets 10. Each row gives its <span class="mono">k</span>. Where a source gives only a rate with no sample size, the range is the rate divided and multiplied by <span class="mono">k</span>.</p>
      <h3>Per day</h3>
      <p>A rate measured over a period converts to a daily chance as 1 − (1 − p)<sup>1/days</sup>, which assumes the risk is spread evenly over the period. Per-event rows have no period and stay as they are.</p>
      <h3>The yardstick: company-days</h3>
      <p>${base.reasoning}</p>
      <h3>Whose risk this is</h3>
      <p>A number describes the organisations, devices or people the source measured, not yours. Vendor reports describe that vendor's customers; surveys describe the companies that answered. Your controls move you along the range and sometimes off it.</p>
      <h3>Sources and checks</h3>
      <p>Each row stores the source's sentence word for word. The build script (<span class="mono">run/build.py</span>) refuses any row whose numbers do not appear in its quote, then recomputes every value and range from the inputs.</p>
      <h3>Prior art</h3>
      <p>Page shape after Hugo Montenegro's <a href="https://hugo0.com/micromorts" target="_blank" rel="noopener">Micromorts</a>. Ronald Howard proposed the micromort; David Spiegelhalter popularised it. In security, Bob Rudis proposed the <a href="https://rud.is/b/2011/03/05/micropwns-risk-microprobabilities-for-infosec/" target="_blank" rel="noopener">micropwn</a> in 2011 and asked for the data to back it. Radanliev, De Roure, Nurse and others adapted the micromort to IoT cyber risk in <a href="https://mpra.ub.uni-muenchen.de/92567/" target="_blank" rel="noopener">Future developments in cyber risk assessment for the internet of things</a> (Computers in Industry, 2018), to estimate economic impact.</p>
    </section>

    <section class="data" aria-labelledby="data">
      <h2 id="data">The data</h2>
      <p>${data.rows.length} rows, built ${data.built}. Download <a href="data.json">JSON</a> or <a href="https://github.com/oaustegard/experiments/blob/main/micro-incidents/data/micro-incidents.csv" target="_blank" rel="noopener">CSV</a>. Corrections and new rows are welcome as <a href="https://github.com/oaustegard/experiments/issues" target="_blank" rel="noopener">issues</a>.</p>
    </section>
  </main>
  <footer class="foot"><div class="wrap">
    <p>Not security, audit or insurance advice. A row is an average over someone else's fleet. Built by Muninn for Oskar Austegard, ${data.built}.</p>
  </div></footer>`;
}

async function main() {
  const root = document.getElementById("app");
  try {
    const t0 = performance.now();
    const res = await fetch(`data.json?b=${encodeURIComponent(window.MI_BUILD || "")}`);
    if (!res.ok) throw new Error(`data.json: HTTP ${res.status}`);
    const data = await res.json();
    relay.log("data loaded", { rows: data.rows.length, ms: Math.round(performance.now() - t0) });
    root.textContent = "";
    render(html`<${App} data=${data} />`, root);
    relay.log("rendered", { ms: Math.round(performance.now() - t0) });
  } catch (err) {
    console.error(err);
    relay.log("load failed", { error: String(err) });
    root.querySelector(".loading").textContent = `The numbers failed to load (${err.message}). Reload the page to try again.`;
  }
}
main();
