// The MSD alias rewriter, ported from Python (shimmer/domain-msd/lib.py Rewriter, sparseup-v2-msd-vocab SpanTagger,
// shimmer/domain-msd/vb/tv/tagger.py keys). It finds every surface form of a catalog concept (IL1B, IL-1β,
// interleukin-1 beta) by greedy longest match over up to 8 words and replaces it with the concept's canonical
// name. The demo's documents were indexed after this rewrite, so queries get the same one.
//
//   const rw = makeRewriter(await (await fetch("rewrite.json")).json());
//   rw("IL1B in sepsis")  ->  " interleukin 1 beta  in sepsis"   (whatever canon holds for that concept)
//
// test/rewrite_check.mjs runs this file in Node against Python's output for every MSD query, title and abstract.

const GREEK = { "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "ε": "epsilon", "ζ": "zeta",
  "η": "eta", "θ": "theta", "ι": "iota", "κ": "kappa", "λ": "lambda", "μ": "mu",
  "ν": "nu", "ξ": "xi", "π": "pi", "ρ": "rho", "σ": "sigma", "τ": "tau", "φ": "phi",
  "χ": "chi", "ψ": "psi", "ω": "omega" };
const GREEK_INITIAL = [["alpha", "a"], ["beta", "b"], ["gamma", "g"], ["delta", "d"], ["kappa", "k"],
  ["epsilon", "e"], ["lambda", "l"], ["zeta", "z"], ["theta", "t"], ["omega", "o"]];
// Python's \b after a word character: the next character is not a Unicode word character (or the string ends).
const INITIAL_RE = GREEK_INITIAL.map(([name, ini]) => [new RegExp(`(?<=[0-9\\-\\s])${name}(?![\\p{L}\\p{N}_])`, "gu"), ini]);
const WORD = /[^\s,;:()\[\]{}"'“”‘’\/-]+/gu;
const MAX_NGRAM = 8;

function ascii(s) {
  s = s.normalize("NFKC");
  for (const [g, name] of Object.entries(GREEK)) s = s.split(g).join(name).split(g.toUpperCase()).join(name);
  return s;
}

// Normalized match keys for one surface form: spelled Greek, and Latin-initial Greek. Insertion order k1, k2.
export function keys(surface) {
  const s = ascii(surface).toLowerCase();
  const out = new Set();
  const k1 = s.replace(/[^a-z0-9]/g, "");
  if (k1) out.add(k1);
  let k2 = s;
  for (const [re, ini] of INITIAL_RE) k2 = k2.replace(re, ini);
  k2 = k2.replace(/[^a-z0-9]/g, "");
  if (k2) out.add(k2);
  return out;
}

const needsCase = (k) => /^[a-z]+$/.test(k) && k.length <= 5;
const upperOk = (raw) => { let n = 0; for (const c of raw) if (/\p{Uppercase}/u.test(c)) n++; return n >= 2; };

export function makeTagger({ alias, block, case_free }) {
  const aliasMap = new Map(Object.entries(alias)), blockSet = new Set(block), caseFree = new Set(case_free);
  return function spans(text) {
    const words = [];
    for (const m of text.matchAll(WORD)) {
      let s = m.index, e = m.index + m[0].length;
      while (s < e && text[s] === ".") s++;
      while (e > s && text[e - 1] === ".") e--;
      if (s < e) words.push([s, e, text.slice(s, e)]);
    }
    const nk = words.map(([, , w]) => keys(w));
    const out = [];
    let i = 0;
    while (i < words.length) {
      let hit = null;
      for (let n = Math.min(MAX_NGRAM, words.length - i); n > 0; n--) {
        let cands = new Set([""]);
        for (let j = i; j < i + n; j++) {
          if (!nk[j].size) continue;
          const next = new Set();
          for (const c of cands) for (const k of nk[j]) next.add(c + k);
          cands = next.size > 16 ? new Set([...next].slice(0, 16)) : next;
        }
        const raw = words.slice(i, i + n).map((w) => w[2]).join(" ");
        const ok = [...cands].sort().filter((c) => !needsCase(c) || caseFree.has(c) || upperOk(raw));
        const c = ok.find((c) => aliasMap.has(c));
        if (c !== undefined) hit = [aliasMap.get(c), n];
        else if (ok.some((c) => blockSet.has(c))) hit = [null, n];
        if (hit) break;
      }
      if (hit) {
        if (hit[0]) out.push([words[i][0], words[i + hit[1] - 1][1], hit[0]]);
        i += hit[1];
      } else i++;
    }
    return out;
  };
}

export function makeRewriter(tables) {
  const spans = makeTagger(tables), canon = tables.canon;
  const rewrite = (text) => {
    const out = [];
    let last = 0;
    for (const [s, e, cid] of spans(text)) { out.push(text.slice(last, s), " " + canon[cid] + " "); last = e; }
    out.push(text.slice(last));
    return out.join("");
  };
  rewrite.spans = spans;
  return rewrite;
}
