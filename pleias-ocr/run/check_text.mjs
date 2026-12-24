// Text primitives, table builder and markdown writer against the recorded Python results.
//   node run/check_text.mjs FX
// Prints one line per function: cases, differing. Exits 1 on any difference or when a function ran no cases.
import { readFileSync } from "node:fs";
import { loadPage, loadPrim, listPages } from "./fx.mjs";
import * as U from "../web/uprops.js";
import * as P from "../web/pytext.js";
import { build, TIES } from "../web/tablefmt.js";
import { toMarkdown } from "../web/markdown.js";

const fx = process.argv[2];
if (!fx) { console.error("usage: node run/check_text.mjs FX"); process.exit(1); }
U.setExceptions(JSON.parse(readFileSync(new URL("../web/uexc.json", import.meta.url), "utf8")));

const tally = new Map();
const first = new Map();
function check(name, expected, actual, label) {
  const t = tally.get(name) ?? { cases: 0, diff: 0 };
  t.cases++;
  if (!same(expected, actual)) {
    t.diff++;
    if (!first.has(name)) first.set(name, { label, expected, actual });
  }
  tally.set(name, t);
}
// booleans from Python checks compare as 0 / 1
function same(e, a) {
  if (typeof a === "boolean" && typeof e === "number") a = a ? 1 : 0;
  if (typeof e === "boolean" && typeof a === "number") e = e ? 1 : 0;
  if (Array.isArray(e)) return Array.isArray(a) && e.length === a.length && e.every((v, i) => same(v, a[i]));
  if (e !== null && typeof e === "object") {
    if (a === null || typeof a !== "object") return false;
    const ke = Object.keys(e), ka = Object.keys(a);
    return ke.length === ka.length && ke.every((k) => k in a && same(e[k], a[k]));
  }
  return Object.is(e, a) || e === a;
}
const show = (v) => JSON.stringify(v, (k, x) => (x === undefined ? "undefined" : x)).slice(0, 300);

// ---- text primitives: fx/prim meta ----
const prim = loadPrim(fx);
const pm = prim.meta;
const colsOf = (cols, rows, names, fns) => {
  rows.forEach((row) => {
    names.forEach((name, k) => {
      const f = fns[name];
      if (!f) return;
      check(`${cols}.${name}`, row[k], f(row[0]), JSON.stringify(row[0]));
    });
  });
};
// text.chars: [char, isspace, isalpha, isdigit, isupper, isalnum, combining, lower, fold]
colsOf("char", pm["text.chars"], pm["text.char_cols"], {
  isspace: (c) => U.isSpace(c),
  isalpha: (c) => P.isAlpha(c),
  isdigit: (c) => P.isDigit(c),
  isupper: (c) => P.isUpper(c),
  isalnum: (c) => P.isAlnum(c),
  combining: (c) => U.combiningClass(c),
  lower: (c) => c.toLowerCase(),
  fold: (c) => P.foldAscii(c),
});
// text.strs: [s, strip, split, lower, isalpha, isupper, isdigit, escape, crc32, fold]
colsOf("str", pm["text.strs"], pm["text.str_cols"], {
  strip: (s) => P.strip(s),
  split: (s) => P.split(s),
  lower: (s) => s.toLowerCase(),
  isalpha: (s) => P.isAlpha(s),
  isupper: (s) => P.isUpper(s),
  isdigit: (s) => P.isDigit(s),
  escape: (s) => P.htmlEscape(s),
  crc32: (s) => P.crc32(s),
  fold: (s) => P.foldAscii(s),
});
// text.pairs: {a, b, ratio, opcodes, lev}
for (const q of pm["text.pairs"]) {
  const a = Array.from(q.a), b = Array.from(q.b);
  const sm = new P.SequenceMatcher(a, b);
  check("pair.ratio", q.ratio, sm.ratio(), JSON.stringify([q.a, q.b]));
  check("pair.opcodes", q.opcodes, sm.opcodes(), JSON.stringify([q.a, q.b]));
  check("pair.lev", q.lev, P.levenshtein(a, b), JSON.stringify([q.a, q.b]));
}

// ---- tables and markdown, per page ----
const pages = listPages(fx);
let builds = 0;
for (const name of pages) {
  const page = loadPage(`${fx}/${name}`);
  if (page.has("tables")) {
    for (const t of page.get("tables")) {
      const A = t.args;
      const lines = new Map(A.lines);
      const head = new Set(A.head);
      let hr = null;
      if (A.hr) {
        const h = page.get(A.hr);
        hr = { w: h.dims[1], h: h.dims[0], data: h.data };
      }
      const cspan = A.cspan ? new Map(A.cspan) : null;
      const rspan = A.rspan ? new Map(A.rspan) : null;
      const got = build(lines, A.idx, new Map(A.rowg), new Map(A.colg), new Map(A.cellg), (i) => head.has(i), hr, cspan, rspan);
      builds++;
      check("build", t.result, got, `${name} build #${builds}`);
    }
  }
  if (page.has("doc")) {
    for (const [doc, md, furn] of [["doc", "markdown", "markdown_furniture"], ["doc_fp16", "markdown_fp16"], ["doc_int8", "markdown_int8"]]) {
      if (!page.has(doc)) continue;
      const d = page.get(doc);
      check("markdown", page.get(md), toMarkdown(d, false), `${name} ${doc}`);
      if (furn) check("markdown.furniture", page.get(furn), toMarkdown(d, true), `${name} ${doc}`);
    }
  }
}

let bad = 0;
for (const [name, t] of tally) {
  console.log(`${name.padEnd(18)} cases ${String(t.cases).padStart(6)}   differing ${String(t.diff).padStart(5)}`);
  if (t.diff) bad++;
  if (first.has(name)) {
    const f = first.get(name);
    console.log(`  first: ${f.label}\n    expected ${show(f.expected)}\n    actual   ${show(f.actual)}`);
  }
}
for (const name of ["char.isspace", "char.isalpha", "char.isdigit", "char.isupper", "char.isalnum", "char.combining", "char.lower", "char.fold",
  "str.strip", "str.split", "str.lower", "str.isalpha", "str.isupper", "str.isdigit", "str.escape", "str.crc32", "str.fold",
  "pair.ratio", "pair.opcodes", "pair.lev", "build", "markdown", "markdown.furniture"]) {
  if (!tally.get(name)?.cases) { console.log(`${name.padEnd(18)} cases 0: nothing ran`); bad++; }
}
console.log(`tables: ${builds} build calls; tie count on sort keys: tuple ${TIES.tuple}, int ${TIES.int}`);
console.log(`unicode: fixture ${pm["text.unicode"]}`);
process.exit(bad ? 1 : 0);
