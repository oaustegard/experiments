import { h, render } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import htm from "htm";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "ui-sdk/segmented-control.js";
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger } from "ui-sdk/accordion.js";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxLabel, ComboboxList, ComboboxTrigger } from "ui-sdk/combobox.js";
import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from "ui-sdk/number-input.js";

const html = htm.bind(h);
const relay = window.relay || { log() {} };

const CATS = {
  breakin: { label: "Attack", note: "an attacker gets in, or tricks someone into letting them in" },
  outage: { label: "Outage", note: "something stops working" },
  leak: { label: "Leak", note: "data or a secret is exposed" },
  error: { label: "Error", note: "something is wrong, lost or destroyed" },
  company: { label: "Whole company", note: "anything that hits one company over a year" },
};

// How sure a row is, from its model-doubt factor k (see How this works).
function sureness(k) {
  if (k >= 10) return ["Design target", "a vendor's engineering goal, not a count of real failures"];
  if (k >= 3) return ["Rough", "a survey or self-reported figure"];
  if (k >= 2) return ["Fair", "vendor data or an estimate with a stated method"];
  return ["Solid", "a count from a study, a regulator or a large fleet"];
}

// ---------- formatting ----------
function sig(v, n = 2) {
  if (v === 0) return "0";
  const d = Math.max(0, n - 1 - Math.floor(Math.log10(Math.abs(v))));
  return Number(v.toFixed(Math.min(d, 20))).toLocaleString("en-US", { maximumFractionDigits: Math.min(d, 20) });
}
function bigNum(n) {
  if (n >= 1e12) return `${sig(n / 1e12, 2)} trillion`;
  if (n >= 1e9) return `${sig(n / 1e9, 2)} billion`;
  if (n >= 1e6) return `${sig(n / 1e6, 2)} million`;
  return Math.round(Number(n.toPrecision(2))).toLocaleString("en-US");
}
// "1 in N" reads well down to 1 in 2; likelier than that, "N in 10" does ("1 in 1.4" does not).
function oneInLong(p) {
  if (!(p > 0)) return null;
  if (p >= 0.95) return "almost every one";
  if (p > 0.5) return `${Math.round(p * 10)} in 10`;
  const n = 1 / p;
  if (n < 10) return `1 in ${sig(n, 2)}`;
  return `1 in ${bigNum(n)}`;
}
function fmtPct(p) {
  if (p >= 0.9995) return "over 99.9%";
  return `${sig(p * 100, 2)}%`;
}

// ---------- scale ----------
function value(r, perDay) {
  if (perDay && r.duration_days && r.duration_days !== 1) {
    return { mid: r.micro_per_day, low: r.micro_per_day_low, high: r.micro_per_day_high, converted: true };
  }
  return { mid: r.micro, low: r.micro_low, high: r.micro_high, converted: false };
}
function Odds({ r, perDay }) {
  const v = value(r, perDay);
  const o = oneInLong(v.mid / 1e6);
  if (v.converted) return html`<span><strong class="mono">${o}</strong> on any one day</span>`;
  if (o === "almost every one") return html`<span><strong>Almost all</strong> ${r.odds_unit}</span>`;
  return html`<span><strong class="mono">${o}</strong> ${r.odds_unit}</span>`;
}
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
// Scale positions are log10 of the probability times a million (the stored unit).
function tickLabel(e) {
  const n = Math.pow(10, 6 - e);
  if (n <= 1) return ["certain", "certain"];
  const word = (v, unit, short) => [`1 in ${v === 1 ? "a" : v} ${unit}`, `1 in ${v}${short}`];
  if (n >= 1e12) return word(n / 1e12, "trillion", "T");
  if (n >= 1e9) return word(n / 1e9, "billion", "B");
  if (n >= 1e6) return word(n / 1e6, "million", "M");
  return [`1 in ${n.toLocaleString("en-US")}`, n >= 1e3 ? `1 in ${n / 1e3}k` : `1 in ${n}`];
}

// ---------- pieces ----------
function Segmented({ label, value: v, onChange, items }) {
  return html`<${SegmentedControl} aria-label=${label} value=${v}
      onValueChange=${(next) => next != null && onChange(next)}>
    <${SegmentedControlIndicator} />
    ${items.map(([val, text]) => html`<${SegmentedControlItem} key=${val} value=${val}>${text}</${SegmentedControlItem}>`)}
  </${SegmentedControl}>`;
}

function Axis({ scale, mark }) {
  // Label every thousandfold step (a thousand, a million, a billion), so labels stay round and apart.
  // The leftmost edge is skipped: a label there has no room and runs into its neighbour.
  const labelled = scale.ticks.filter((e) => e % 3 === 0 && scale.x(Math.pow(10, e)) >= 6);
  const mx = mark ? scale.x(mark.value) : null;
  return html`<div class="axis" aria-hidden="true">
    <div class="axis-label">What can go wrong, rarest first</div>
    <div class="axis-track">
      ${labelled.map((e, i) => { const x = scale.x(Math.pow(10, e)); return html`<span class=${`tick${i % 2 ? " t-alt" : ""}${x > 95 ? " t-end" : ""}${x < 5 ? " t-start" : ""}`} style=${`left:${x}%`}><span class="t-long">${tickLabel(e)[0]}</span><span class="t-short">${tickLabel(e)[1]}</span></span>`; })}
      ${mark ? html`<span class=${`tick tick-base${mx > 70 ? " t-base-end" : ""}`} style=${`left:${mx}%`}>${mark.label}</span>` : null}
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
  const id = `calc-${r.id}`;
  return html`<div class="calc">
    <label class="calc-label" for=${id}>How many ${r.calc_noun}?</label>
    <${NumberInput} value=${n} min=${1} max=${1e9} step=${1} largeStep=${100}
        onValueChange=${(x) => { if (x != null) setN(x); }}
        onValueCommit=${(x) => relay.log("calc", { id: r.id, n: x })}>
      <${NumberInputGroup}>
        <${NumberInputDecrement} aria-label="Fewer">−</${NumberInputDecrement}>
        <${NumberInputControl} id=${id} />
        <${NumberInputIncrement} aria-label="More">+</${NumberInputIncrement}>
      </${NumberInputGroup}>
    </${NumberInput}>
    <p class="calc-out">
      Chance it happens at least once: <strong>${fmtPct(atLeast)}</strong>. Expected number of times: <strong>${sig(n * p, 2)}</strong>.
      ${r.calc_hint ? html`<span class="calc-hint">${r.calc_hint}</span>` : null}
    </p>
  </div>`;
}

function Detail({ r, onCompare }) {
  const [word, why] = sureness(r.k);
  const lo = oneInLong(r.micro_high / 1e6), hi = oneInLong(r.micro_low / 1e6);
  return html`<div class="detail">
    <p class="hook">${r.hook}</p>
    <dl class="facts">
      <div><dt>What counts</dt><dd>${r.what}</dd></div>
      <div><dt>How it was measured</dt><dd>${r.measured}</dd></div>
      <div><dt>How sure</dt><dd><strong>${word}</strong>: ${why}. Likely between ${lo} and ${hi} ${r.odds_unit}.</dd></div>
      <div><dt>Keep in mind</dt><dd>${r.caveat}</dd></div>
      <div><dt>Source</dt><dd><a href=${r.source_url} target="_blank" rel="noopener">${r.source_name || r.source_url}</a>
        ${r.quote ? html`<span class="quote">${r.quote_kind === "paraphrase" ? "In summary: " : "It says: "}“${r.quote}”</span>` : null}</dd></div>
    </dl>
    <div class="detail-foot">
      <${Calculator} r=${r} />
      <div class="detail-actions">
        <button type="button" class="action" onClick=${() => onCompare(r.id)}>Compare with another risk</button>
        <${CopyLink} id=${r.id} />
      </div>
    </div>
  </div>`;
}

function rowUrl(id) {
  return `${location.origin}${location.pathname}#${id}`;
}

function CopyLink({ id }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(rowUrl(id));
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch (e) {
      history.replaceState(null, "", `#${id}`);  // the address bar then holds the link to copy by hand
    }
    relay.log("copy link", { id });
  };
  return html`<button type="button" class="action" onClick=${copy}>${done ? "Link copied" : "Copy link to this risk"}</button>`;
}

function Ladder({ rows, perDay, baseline, open, onOpen, onCompare }) {
  const scale = useScale(rows, perDay);
  return html`<div class="ladder">
    <${Axis} scale=${scale} mark=${perDay
      ? { value: baseline.micro_per_day, label: "ordinary company, one day" }
      : { value: baseline.annual_probability * 1e6, label: "ordinary company, one year" }} />
    <${Accordion} multiple value=${open} onValueChange=${onOpen}>
      ${rows.map((r) => {
        return html`<${AccordionItem} key=${r.id} value=${r.id} id=${r.id} class=${`row cat-${r.category}`}>
          <${AccordionHeader} render=${html`<h3 />`}>
            <${AccordionTrigger} class="row-trigger">
              <span class="row-text">
                <span class="row-title">${r.title}</span>
                <span class="row-sub"><span class="chip">${CATS[r.category].label}</span><${Odds} r=${r} perDay=${perDay} /></span>
              </span>
              <${Bar} r=${r} scale=${scale} perDay=${perDay} />
            </${AccordionTrigger}>
          </${AccordionHeader}>
          <${AccordionPanel} class="row-panel"><${Detail} r=${r} onCompare=${onCompare} /></${AccordionPanel}>
        </${AccordionItem}>`;
      })}
    </${Accordion}>
  </div>`;
}

function Picker({ label, rows, value: v, onChange, id }) {
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const sorted = rows.slice().sort((a, b) => a.title.localeCompare(b.title));
  return html`<${Combobox} value=${v} itemToLabel=${(x) => byId[x]?.title ?? ""}
      onValueChange=${(next) => { if (next) onChange(next); }}>
    <div class="picker">
      <${ComboboxLabel} class="picker-label">${label}</${ComboboxLabel}>
      <div class="picker-row">
        <${ComboboxInput} id=${id} placeholder="Type to search the risks" />
        <${ComboboxTrigger} aria-label=${`Show all risks for ${label.toLowerCase()}`}>▾</${ComboboxTrigger}>
      </div>
    </div>
    <${ComboboxContent} class="picker-pop">
      <${ComboboxEmpty}>No risk matches that.</${ComboboxEmpty}>
      <${ComboboxList}>
        ${sorted.map((r) => html`<${ComboboxItem} key=${r.id} value=${r.id} label=${r.title}>
          <span class="pi-title">${r.title}</span><span class="pi-odds mono">${oneInLong(r.p)}</span>
        </${ComboboxItem}>`)}
      </${ComboboxList}>
    </${ComboboxContent}>
  </${Combobox}>`;
}

// A short noun phrase for one exposure ("clicking a phishing link"), from the copy file.
const one = (r) => r.one || r.title.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase());


function times(x) {
  if (x < 10) return sig(x, 2);
  return bigNum(x);
}

function Compare({ rows, a, b, setA, setB }) {
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const A = byId[a], B = byId[b];
  let out = null;
  if (A && B) {
    const [hi, lo] = A.p >= B.p ? [A, B] : [B, A];
    const ratio = hi.p / lo.p;
    // How many of the rarer exposure add up to the same chance as one of the likelier one.
    const same = Math.log1p(-Math.min(hi.p, 0.999999)) / Math.log1p(-lo.p);
    // Natural frequencies: enough tries that the rarer risk happens about once, and never fewer than 100.
    const n = Math.max(100, Number((1 / lo.p).toPrecision(2)));
    const hiCount = n * hi.p, loCount = n * lo.p;
    const count = (c) => (c < 1.5 ? "about 1" : `about ${c < 10 ? sig(c, 2) : bigNum(c)}`);
    const q = (r) => `“${r.title.replace(/\.$/, "")}”`;
    out = html`<div class="cmp-out" aria-live="polite">
      <div class="cmp-pair">
        <div class=${`cmp-side cat-${A.category}`}><span class="cmp-odds mono">${oneInLong(A.p)}</span><span>${A.odds_unit}</span></div>
        <div class=${`cmp-side cat-${B.category}`}><span class="cmp-odds mono">${oneInLong(B.p)}</span><span>${B.odds_unit}</span></div>
      </div>
      ${A.id === B.id ? html`<p class="cmp-head">Pick two different risks.</p>` : ratio < 1.15
        ? html`<p class="cmp-head">${q(A)} and ${q(B)} are about equally likely.</p>`
        : html`<p class="cmp-head">${q(hi)} is about <strong>${times(ratio)} times as likely</strong> as ${q(lo)}.</p>`}
      ${A.id !== B.id && ratio >= 1.15 ? html`<ul class="cmp-facts">
        <li>Out of ${bigNum(n)} ${hi.odds_unit}: <strong>${count(hiCount)}</strong>.</li>
        <li>Out of ${bigNum(n)} ${lo.odds_unit}: <strong>${count(loCount)}</strong>.</li>
        ${Math.abs(same / ratio - 1) > 0.1 ? html`<li>To run the same chance of it happening at least once as ${one(hi)}, it takes about <strong>${times(same)} ${lo.odds_unit}</strong>. Not ${times(ratio)}: when a risk is already likely, adding tries does not add odds one for one.</li>` : null}
        ${A.category !== B.category ? html`<li class="muted">These count different kinds of outcome (${CATS[A.category].label.toLowerCase()} and ${CATS[B.category].label.toLowerCase()}), so this compares how often each happens, not how much damage it does.</li>` : null}
      </ul>` : null}
    </div>`;
  }
  return html`<section class="compare" id="compare" aria-labelledby="compare-h">
    <h2 id="compare-h">Compare two risks</h2>
    <p class="caption">Pick any two risks to see how many times likelier one is, and how often each happens out of the same number of tries.</p>
    <div class="cmp-pickers">
      <${Picker} label="First risk" id="cmp-a" rows=${rows} value=${a} onChange=${setA} />
      <${Picker} label="Second risk" id="cmp-b" rows=${rows} value=${b} onChange=${setB} />
    </div>
    ${out}
  </section>`;
}

function Example({ r }) {
  return html`<li><span class="mono">${oneInLong(r.p)}</span><span>${r.title.replace(/\.$/, "")} <span class="muted">(${r.odds_unit})</span></span></li>`;
}

// A mangled link (a stray "%") must not stop the page from rendering.
function hashText() {
  try { return decodeURIComponent(location.hash); } catch (e) { return location.hash; }
}

function App({ data }) {
  const [cat, setCat] = useState("all");
  const [mode, setMode] = useState("measured");
  const fromHash = () => {
    const id = hashText().slice(1);
    return data.rows.some((r) => r.id === id) ? id : null;
  };
  const ids = new Set(data.rows.map((r) => r.id));
  const fromCompareHash = () => {
    const m = /^#compare-(.+)--(.+)$/.exec(hashText());
    return m && ids.has(m[1]) && ids.has(m[2]) ? [m[1], m[2]] : null;
  };
  const initCmp = fromCompareHash() || ["phish-email-click-eth-field-study", "hdd-drive-day"];
  const [cmpA, setCmpA] = useState(initCmp[0]);
  const [cmpB, setCmpB] = useState(initCmp[1]);
  const setPair = (a, b) => {
    setCmpA(a); setCmpB(b);
    history.replaceState(null, "", `#compare-${a}--${b}`);
    relay.log("compare", { a, b });
  };
  const compareFrom = (id) => {
    setPair(id, id === cmpA ? cmpB : cmpA);
    document.getElementById("compare")?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const [open, setOpen] = useState(() => (fromHash() ? [fromHash()] : []));
  const [scrollTo, setScrollTo] = useState(() => fromHash() || (fromCompareHash() ? "compare" : null));
  const onOpen = (v) => {
    const added = v.find((id) => !open.includes(id));
    setOpen(v);
    const url = added ? `#${added}` : v.length ? `#${v[v.length - 1]}` : location.pathname + location.search;
    history.replaceState(null, "", url);
    relay.log("open", { rows: v });
  };
  useEffect(() => {
    const onHash = () => {
      const pair = fromCompareHash();
      if (pair) { setCmpA(pair[0]); setCmpB(pair[1]); setScrollTo("compare"); return; }
      const id = fromHash();
      if (!id) return;
      setCat("all");
      setOpen((o) => (o.includes(id) ? o : [...o, id]));
      setScrollTo(id);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (!scrollTo) return;
    const el = document.getElementById(scrollTo);
    if (el) el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    relay.log("deep link", { id: scrollTo, found: !!el });
    setScrollTo(null);
  }, [scrollTo]);
  const perDay = mode === "day";
  const base = data.baseline;
  const byId = Object.fromEntries(data.rows.map((r) => [r.id, r]));
  const rows = useMemo(() => {
    const list = data.rows.filter((r) => cat === "all" || r.category === cat);
    const key = (r) => value(r, perDay).mid;
    return list.slice().sort((a, b) => key(a) - key(b));
  }, [cat, perDay]);
  const examples = ["hdd-drive-day", "git-commit-hardcoded-secret", "phish-email-click-eth-field-study"].map((id) => byId[id]).filter(Boolean);
  const tabs = [["all", `All ${data.rows.length}`], ...Object.entries(CATS).map(([k, c]) => [k, c.label])];

  return html`
  <header class="masthead"><div class="wrap">
    <p class="eyebrow">Enterprise IT risks on one scale</p>
    <h1>What are the odds?</h1>
    <p class="dek">How likely is this to break your company?</p>
    <p class="lede">Each risk below is one thing going wrong once, given as plain odds from a published count:
      how many phishing emails get clicked, how many hard drives die each day, how many git commits leak a password.
      Putting them on one scale lets you compare very different risks.</p>
    <ul class="featured">${examples.map((r) => html`<${Example} r=${r} />`)}</ul>
    <div class="yardstick">
      <div class="ys-num mono">${oneInLong(base.micro_per_day / 1e6)}</div>
      <div class="ys-text">is the chance that an ordinary company has a cyber incident that costs it something on any given day.${" "}${base.label}. The chart marks the yearly figure, and the daily one when you switch it to Per day.</div>
    </div>
  </div></header>

  <main class="wrap">
    <section aria-labelledby="numbers">
      <div class="section-head">
        <h2 id="numbers">All ${data.rows.length} risks</h2>
        <p class="caption">Each row is one thing going wrong once. The dot is the best estimate and the line is the likely range. The scale is logarithmic: each gridline is ten times likelier than the one to its left. Open a row to see how it was measured, its source, and a calculator for your own numbers.</p>
      </div>
      <div class="controls">
        <${Segmented} label="Kind of incident" value=${cat} onChange=${(v) => { setCat(v); relay.log("filter", { cat: v }); }} items=${tabs} />
        <${Segmented} label="How to count rows measured over a period" value=${mode} onChange=${(v) => { setMode(v); relay.log("mode", { mode: v }); }}
          items=${[["measured", "As measured"], ["day", "Per day"]]} />
      </div>
      ${perDay ? html`<p class="note">Rows measured over a period, such as a laptop for a year, now show the chance on one day, so they line up with the ordinary company's daily risk. Rows about a single event, such as one email, are unchanged.</p>` : null}
      <${Ladder} rows=${rows} perDay=${perDay} baseline=${base} open=${open} onOpen=${onOpen} onCompare=${compareFrom} />
    </section>

    <${Compare} rows=${data.rows} a=${cmpA} b=${cmpB} setA=${(v) => setPair(v, cmpB)} setB=${(v) => setPair(cmpA, v)} />

    <section class="how" aria-labelledby="how">
      <h2 id="how">How this works</h2>
      <h3>The numbers</h3>
      <p>Every row is a published count of bad outcomes divided by a published count of tries: 6,680 clicks out of 117,864 phishing emails is 1 in 18, and 1,498 dead drives out of 31.6 million drive-days is 1 in 21,000. Each row says exactly what counts, because the sources measure different things. Comparing kinds is fair only as far as the outcomes are alike: a misdirected email and a ransomware attack are both incidents, and they are not the same size.</p>
      <h3>The kinds</h3>
      <p>${Object.values(CATS).map((c, i, a) => html`<strong>${c.label}</strong>: ${c.note}${i < a.length - 1 ? "; " : "."}`)}</p>
      <h3>How sure each number is</h3>
      <p>Each row gives a likely range as well as a best estimate. The range is wide when the count is small (4 failures) and narrow when it is large (4,000). It is then widened by how far to trust the source: a little for a count from a study, regulator or large fleet (Solid), more for vendor data (Fair), most for surveys and self-reported figures (Rough), and most of all for a design target, which is a vendor's goal rather than a count.</p>
      <p class="tech">In detail: an exact binomial (Clopper–Pearson) 90% interval on the counts, with its odds divided and multiplied by a factor <span class="mono">k</span> of 1.5, 2, 3 or 10 for those four grades. Where a source gives a rate with no sample size, only the <span class="mono">k</span> widening applies.</p>
      <h3>Per day</h3>
      <p>A risk measured over a period is turned into a daily chance as 1 − (1 − p)<sup>1/days</sup>, which assumes it is spread evenly over the period.</p>
      <h3>The ordinary company's day</h3>
      <p>${base.reasoning}</p>
      <h3>Whose risk this is</h3>
      <p>A number describes the companies, devices or people the source measured, not yours. Vendor reports describe that vendor's customers, and surveys describe the companies that answered. Your own controls move you along the range and sometimes off it.</p>
      <h3>Sources and checks</h3>
      <p>Each row keeps a short passage from its source. The build script (<span class="mono">run/build.py</span>) refuses a row whose key count does not appear in that passage, then recomputes every value and range from the counts. Three rows summarise their source instead of quoting it and say so.</p>
      <h3>Prior art</h3>
      <p>The page follows Hugo Montenegro's <a href="https://hugo0.com/micromorts" target="_blank" rel="noopener">Micromorts</a>, where a micromort is a one-in-a-million chance of death; this page gives plain odds instead of a unit. Ronald Howard proposed the micromort and David Spiegelhalter popularised it. In security, Bob Rudis proposed the <a href="https://rud.is/b/2011/03/05/micropwns-risk-microprobabilities-for-infosec/" target="_blank" rel="noopener">micropwn</a> in 2011 and asked for the data to back it. Radanliev, De Roure, Nurse and others adapted the micromort to IoT cyber risk in <a href="https://mpra.ub.uni-muenchen.de/92567/" target="_blank" rel="noopener">Future developments in cyber risk assessment for the internet of things</a> (Computers in Industry, 2018), to estimate economic impact.</p>
    </section>

    <section class="data" aria-labelledby="data">
      <h2 id="data">The data</h2>
      <p>${data.rows.length} rows, built ${data.built}. Download <a href="data.json">JSON</a> or <a href="https://github.com/oaustegard/experiments/blob/main/micro-incidents/data/micro-incidents.csv" target="_blank" rel="noopener">CSV</a>. Corrections and new rows are welcome as <a href="https://github.com/oaustegard/experiments/issues" target="_blank" rel="noopener">issues</a>.</p>
    </section>
  </main>
  <footer class="foot"><div class="wrap">
    <p>Not security, audit or insurance advice. Each row is an average over someone else's companies, devices or people. Built by Muninn for Oskar Austegard, ${data.built}.</p>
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
