// unhoist: the inverse of ilogs `hoist` (ilogs/archive/hoist.py:83-92), stage 8 of DESIGN-2 section 2.1.
//
// hoist rewrites JSON lines text as  skeleton + SEP + body : every long string value became the marker '"\x1e"' in the
// skeleton, and the body holds the decoded values, each followed by END. unhoist puts each value back between quotes,
// escaped as Python's json.dumps(v, ensure_ascii=False) does. JSON.stringify gives the same text for every string without
// a lone surrogate (DESIGN-2 section 3.2; test/codec/hoist.test.mjs checks all code points against Python's json module).
// A lone surrogate cannot come out of strict UTF-8 detokenisation, but the port stays exact there too: Python writes it
// raw, JSON.stringify writes \udXXX, and `lone` below turns that back.

export const MARK = '"\x1e"';
export const SEP = "\x1e\x1e";
export const END = "\n\x1e";

const LONE_SURROGATE = /[\ud800-\udfff]/u; // with the u flag the class matches only unpaired surrogates
// an escape of JSON.stringify's output; `\\` and `\"` are consumed whole so a backslash text "\ud800" is not mistaken
const ESCAPE = /\\(?:u(d[89a-f][0-9a-f]{2})|[^])/g;

/** json.dumps(s, ensure_ascii=False) */
export function dumps(s) {
  const j = JSON.stringify(s);
  if (!LONE_SURROGATE.test(s)) return j;
  return j.replace(ESCAPE, (m, hex) => (hex === undefined ? m : String.fromCharCode(parseInt(hex, 16))));
}

/** The original text from hoist's output (outputs hoist flagged True). Throws Error where hoist.py raises ValueError. */
export function unhoist(out) {
  const k = out.indexOf(SEP);
  if (k < 0 || !out.endsWith(END)) throw new Error("not a hoisted text");
  const skel = out.slice(0, k);
  const vals = out.slice(k + SEP.length, out.length - END.length).split(END);
  const parts = skel.split(MARK);
  if (parts.length !== vals.length + 1) throw new Error("hoisted strings do not match the markers");
  const res = [parts[0]];
  for (let i = 0; i < vals.length; i++) res.push(dumps(vals[i]), parts[i + 1]);
  return res.join("");
}

// ---- hoist: the zip side (hoist.py:27-80) ------------------------------------------------------------------------------

// Python's str.strip()/isspace() set: not JS trim (which adds U+FEFF and lacks U+001C..U+001F and U+0085)
const BLANK = /^[\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]*$/;
const NOT_JSON = Symbol("not JSON");
const MAX_INT_DIGITS = 4300; // Python 3.11+: int() of a longer digit string raises ValueError, which hoist catches
const NUM = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/g;

/** (start, end) of every string literal in one JSON line, keys included; throws where the reference raises ValueError */
function literals(line) {
  const out = [];
  let i = line.indexOf('"');
  while (i >= 0) {
    let j = i + 1, k;
    for (;;) {
      k = line.indexOf('"', j);
      if (k < 0) throw NOT_JSON;
      let b = k - 1;
      while (b > i && line[b] === "\\") b--;
      if ((k - 1 - b) % 2 === 0) break;
      j = k + 1;
    }
    out.push([i, k + 1]);
    i = line.indexOf('"', k + 1);
  }
  return out;
}

/** json.loads(line) succeeds: JSON.parse plus what Python adds (NaN, Infinity, -Infinity) and its integer digit limit */
function validJson(line, lits) {
  let text = "", p = 0;
  const outside = (seg) => {
    // numbers: a bare integer past the digit limit is an error in Python
    for (const m of seg.matchAll(NUM)) {
      if (m[1] === undefined && m[2] === undefined && m[0].replace("-", "").length > MAX_INT_DIGITS) return null;
    }
    return seg.replace(/-Infinity|Infinity|NaN/g, "null"); // "-NaN" becomes "-null", invalid in both
  };
  for (const [a, b] of lits) {
    const s = outside(line.slice(p, a));
    if (s === null) return false;
    text += s + line.slice(a, b);
    p = b;
  }
  const s = outside(line.slice(p));
  if (s === null) return false;
  text += s;
  try { JSON.parse(text); return true; } catch { return false; }
}

const cpLen = (s) => { let n = 0; for (const _ of s) n++; return n; };

function isKey(line, end) {
  let j = end;
  while (j < line.length && (line[j] === " " || line[j] === "\t" || line[j] === "\r")) j++;
  return j < line.length && line[j] === ":";
}

/** hoist(text, t = 64) -> [out, flag]: the hoisted text and true, or [text, false] when the reference leaves it alone */
export function hoistFlag(text, t = 64) {
  if (!text || text.includes("\x1e")) return [text, false];
  const skel = [], body = [];
  try {
    for (const line of text.split("\n")) {
      const lits = literals(line);
      if (!BLANK.test(line) && !validJson(line, lits)) return [text, false];
      const parts = [];
      let p = 0;
      for (const [a, b] of lits) {
        if (cpLen(line.slice(a, b)) - 2 < t || isKey(line, b)) continue;
        let v;
        try { v = JSON.parse(line.slice(a, b)); } catch { return [text, false]; }
        if (cpLen(v) < t || v.includes("\x1e") || dumps(v) !== line.slice(a, b)) continue;
        parts.push(line.slice(p, a), MARK);
        body.push(v);
        p = b;
      }
      parts.push(line.slice(p));
      skel.push(parts.join(""));
    }
  } catch (e) {
    if (e === NOT_JSON) return [text, false];
    throw e;
  }
  if (!body.length) return [text, false];
  const out = skel.join("\n") + SEP + body.map((v) => v + END).join("");
  let back;
  try { back = unhoist(out); } catch { return [text, false]; }
  return back === text ? [out, true] : [text, false];
}

/** the hoisted text, or `text` itself when nothing is hoisted */
export function hoist(text, t = 64) {
  return hoistFlag(text, t)[0];
}
