// The net interface of web/nets.d.ts answered from a fixture page's tape: no model runs. Each call must be the next
// one on the tape and its inputs must equal the recorded ones bit for bit; otherwise it rejects, naming the call,
// the first differing index and both values.
//
//   import { loadPage } from "./fx.mjs";  import { createTapeNets, TapeMismatch } from "./nets-tape.mjs";
//   const page = loadPage(join(fx, "03")), nets = createTapeNets(page);
//   ... run the pipeline on nets ...
//   nets.done();                       // throws if taped calls were not made, or a MathState was not freed
//
// createTapeNets(page, { only, loose })
//   only   net names to serve, others are skipped: a test of one stage, e.g. only: ["mathEnc", "mathStep", "rel2"].
//          Names are the tape's; a recognizer is "rec" (all groups) or "rec:base", "rec:hw_latin", ...
//          Calling a net that is left out is a mismatch.
//   loose  {name: share}: accept inputs x with up to that share of values differing, e.g. {linenet: 0.001}, for
//          stages whose pixels the plan allows to differ. "*" covers every net. Shapes, widths, token ids and
//          arguments stay exact. Each accepted difference is added to nets.differences.
// Also on nets:
//   nets.next()         the entry the next call must match ({k, name, H, W, B, ...}, see fx.mjs), or null at the end
//   nets.seek(k)        continue from call net{k}; {only} still applies. Mind that a mathStep needs its mathEnc first.
//   nets.calls          calls answered so far
//   nets.differences    [{call, k, field, count, total, max, index, got, want}]: differences that loose let through
//   nets.states         MathStates not freed yet (a Set)
// A mismatch throws TapeMismatch {k, field, index, got, want} and does not advance the tape.
//
// Rows of mathStep that Python had already dropped come back as id -1, prob 0 and must be fed token 0. det may be
// called with regions false where the tape has them (reg is then null), not the reverse. Python's mathEnc rows and
// steps are the tape's, so a loop that runs one step too many fails on the next entry.

const callName = (e) => `net${e.k} ${e.name}${e.group ? ":" + e.group : ""}`;
const shapeOf = (e) => ["group", "state", "step", "banId", "B", "H", "W", "N", "n"].filter((f) => f in e).map((f) => `${f} ${e[f]}`).join(", ");

export class TapeMismatch extends Error {
  constructor(message, at = {}) { super(message); this.name = "TapeMismatch"; Object.assign(this, at); }
}

// The bits of two arrays compared: {count, index, max} of the differing values, or null when equal.
export function bitDiff(got, want) {
  const bits = (a) => new Uint32Array(a.buffer, a.byteOffset, a.length);
  const a = bits(got), b = bits(want);
  let count = 0, index = -1, max = 0;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) {
    if (!count++) index = i;
    const d = Math.abs(got[i] - want[i]);
    max = Math.max(max, Number.isNaN(d) ? Infinity : d);
  }
  return count ? { count, index, max } : null;
}

export function createTapeNets(page, { only = null, loose = {} } = {}) {
  const tape = page.get("tape"), states = new Set(), differences = [];
  const serves = (e) => !only || only.includes(e.name) || only.includes(`${e.name}:${e.group}`);
  for (const n of [...(only ?? []), ...Object.keys(loose)])
    if (!/^(\*|orientPage|orientLine|det|routeEnc|routePage|rec|rec:(base|cjk|rtl|world|hw_latin)|mathEnc|mathStep|rel2|linenet)$/.test(n))
      throw new Error(`createTapeNets: no net is called ${n}`);
  let at = 0, calls = 0;
  const peek = () => { while (at < tape.length && !serves(tape[at])) at++; return tape[at] ?? null; };

  // The next entry, checked against the call: args {field: value} must equal the entry's, ins {field: array} the tape's.
  function take(name, args, ins) {
    const e = peek(), called = `${name}(${Object.entries(args).map(([k, v]) => `${k} ${v}`).join(", ")})`;
    if (!e) throw new TapeMismatch(`${called}: the tape has no more calls (${calls} answered)`);
    if (e.name !== name) throw new TapeMismatch(`${called}: the tape's next call is ${callName(e)} (${shapeOf(e)})`, { k: e.k, field: "name", got: name, want: e.name });
    for (const [field, got] of Object.entries(args))
      if (got !== e[field]) throw new TapeMismatch(`${callName(e)}: ${field} is ${got}, the tape has ${e[field]} (${shapeOf(e)})`, { k: e.k, field, got, want: e[field] });
    const found = [];
    for (const [field, got] of Object.entries(ins)) {
      const want = page.get(`net${e.k}.in_${field}`);
      const type = want.data.constructor.name;
      if (got?.constructor.name !== type) throw new TapeMismatch(`${callName(e)}: ${field} is a ${got?.constructor.name ?? got}, not a ${type}`, { k: e.k, field });
      if (got.length !== want.data.length) throw new TapeMismatch(`${callName(e)}: ${field} has ${got.length} values, the tape has ${want.data.length} [${want.dims}]`, { k: e.k, field, got: got.length, want: want.data.length });
      const d = bitDiff(got, want.data);
      if (!d) continue;
      const where = [];
      for (let i = d.index, a = want.dims.length - 1; a >= 0; i = Math.floor(i / want.dims[a--])) where.unshift(i % want.dims[a]);
      const g = got[d.index], w = want.data[d.index], total = want.data.length;
      const share = field !== "x" ? 0 : loose[`${name}:${e.group}`] ?? loose[name] ?? loose["*"] ?? 0;
      const same = Object.is(g, w) ? " (same number, different NaN bits)" : g === w ? " (0 and -0)" : "";
      if (d.count > share * total)
        throw new TapeMismatch(`${callName(e)}: ${field} differs first at index ${d.index} [${where}] of [${want.dims}]: got ${Object.is(g, -0) ? "-0" : g}, the tape has ${Object.is(w, -0) ? "-0" : w}${same}; ${d.count} of ${total} values differ, by up to ${d.max} (${shapeOf(e)})`,
          { k: e.k, field, index: d.index, got: g, want: w });
      found.push({ call: callName(e), k: e.k, field, count: d.count, total, max: d.max, index: d.index, got: g, want: w });
    }
    differences.push(...found);
    at++; calls++;
    return { e, out: (n) => page.get(`net${e.k}.${n}`).data };
  }

  const known = (s) => { if (!states.has(s)) throw new TapeMismatch(s?.freed ? "mathStep on a freed MathState" : "not a MathState of this tape"); };
  return {
    async orientPage(x) { return take("orientPage", {}, { x }).out("out"); },
    async orientLine(x, B, W, widths) { return take("orientLine", { B, W }, { w: widths, x }).out("out"); },
    async det(x, H, W, regions) {
      const e = peek();
      if (regions && e?.name === "det" && !e.regions) throw new TapeMismatch(`${callName(e)}: regions asked for, but Python did not read them here`, { k: e.k, field: "regions", got: true, want: false });
      const { out } = take("det", { H, W }, { x });
      return { h: H / 2, w: W / 2, seg: out("seg"), dist: out("dist"), reg: regions ? out("reg") : null };
    },
    async routeEnc(x, B, W, widths) { return take("routeEnc", { B, W }, { w: widths, x }).out("out"); },
    async routePage(emb, geo, N) {
      const { out } = take("routePage", { N }, { emb, geo });
      return { script: out("script"), ink: out("ink"), math: out("math"), hwPage: out("hw_page")[0] };
    },
    async rec(group, x, B, W, widths) {
      const { e, out } = take("rec", { group, B, W }, { w: widths, x });
      return { T: e.T, ids: out("ids"), peak: out("peak"), len: out("len"), ink: out("ink"), emb: group === "base" ? out("emb") : null };
    },
    async mathEnc(x, B, W, widths) {
      const { e } = take("mathEnc", { B, W }, { w: widths, x });
      const s = { B, state: e.state, freed: false };
      states.add(s);
      return s;
    },
    async mathStep(s, tok, step, banId) {
      known(s);
      const { out } = take("mathStep", { state: s.state, step, banId }, { tok });
      return { ids: out("ids"), prob: out("prob") };
    },
    mathFree(s) { if (s.freed) return; known(s); states.delete(s); s.freed = true; },
    async rel2(f, ge, emb, has, n) {
      const { out } = take("rel2", { n }, { f, ge, emb, has });
      return Object.fromEntries(["succ", "start", "same", "cell", "row", "col", "before", "cls", "cspan", "rspan"].map((k) => [k, out(k)]));
    },
    async linenet(x, H, W) { return take("linenet", { H, W }, { x }).out("out"); },
    async ensure() {},

    next: peek,
    seek(k) {
      const i = tape.findIndex((e) => e.k === k);
      if (i < 0) throw new Error(`the tape has no call net${k}`);
      at = i;
    },
    done() {
      const e = peek();
      if (e) throw new TapeMismatch(`${tape.slice(at).filter(serves).length} taped calls were not made, the first is ${callName(e)} (${shapeOf(e)})`, { k: e.k });
      if (states.size) throw new TapeMismatch(`${states.size} MathState not freed`);
    },
    get calls() { return calls; },
    differences, states,
  };
}
