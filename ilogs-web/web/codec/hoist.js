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
