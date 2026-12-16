// Zip-side transforms of the xform kinds (the decode side is ./xforms.js). lnum2: archive/xforms.py:201-270.
// A hook takes the texts and returns null (the transform found nothing: the kind is omitted, xforms.py:558-563) or
// { texts, pay }, pay being the payload as the compact layout stores it, 0x00 + raw (see fieldsenc.js).
//
// Python `\d` is Unicode Nd, but every digit string here must equal the ASCII formatting of its own value (the check at
// xforms.py:215), so a run line starting with a non-ASCII digit never qualifies: matching ASCII digits only is equivalent.
// Lines split on "\n" only, as `str.split`; the prefixes cut are ASCII, so UTF-16 indexing agrees with code points.

export const MIN_RUN = 3; // xforms.py:47
const SEPS2 = ["→", "\t", ":", "-"];
const CLS2 = [0, 1, 2, 2];
const LNUM2_KIND = "lnum2";
export { LNUM2_KIND };

const isDigit = (c) => c >= 48 && c <= 57;
const padStart = (n, w) => { const s = String(n); return s.length >= w ? s : " ".repeat(w - s.length) + s; };

// LNUM2_RE.match(line) = ( *)(\d{1,9})(sep); returns { sp, nd, sep } or null. More than 9 digits cannot match (the digit
// after the ninth blocks every separator).
function matchHead(line) {
  let p = 0;
  while (line.charCodeAt(p) === 32) p++;
  const sp = p;
  while (p - sp < 10 && isDigit(line.charCodeAt(p))) p++;
  const nd = p - sp;
  if (nd < 1 || nd > 9) return null;
  const s = SEPS2.indexOf(line[p]);
  return s < 0 ? null : { sp, nd, sep: s };
}

// xforms.py:206-232: [{ i, n0, k, W, c, seps }]
export function lnum2Runs(lines) {
  const runs = [];
  const N = lines.length;
  let i = 0;
  while (i < N) {
    const m = matchHead(lines[i]);
    if (m === null) { i++; continue; }
    const digits = lines[i].substr(m.sp, m.nd);
    if (digits[0] === "0" && m.nd > 1) { i++; continue; }
    const n0 = Number(digits);
    const W = m.sp ? m.sp + m.nd : 0;
    if (padStart(n0, W) + SEPS2[m.sep] !== lines[i].substr(0, m.sp + m.nd + 1)) { i++; continue; }
    const c = CLS2[m.sep];
    const seps = [m.sep];
    let j = i + 1;
    while (j < N) {
      const h = padStart(n0 + j - i, W);
      const ln = lines[j];
      if (!ln.startsWith(h) || ln.length <= h.length) break;
      const sj = SEPS2.indexOf(ln[h.length]);
      if (sj < 0 || CLS2[sj] !== c) break;
      seps.push(sj); j++;
    }
    if (j - i >= MIN_RUN) { runs.push({ i, n0, k: j - i, W, c, seps }); i = j; } else i++;
  }
  return runs;
}

function uv(x, out) {
  while (x >= 0x80) { out.push((x % 0x80) | 0x80); x = Math.floor(x / 0x80); }
  out.push(x);
}

// xforms.py:250-270
function lnum2Raw(runsPerText) {
  const fmts = [];
  const fid = new Map();
  const sN = [], sGap = [], sK = [], sF = [], sSep = [];
  for (const runs of runsPerText) {
    uv(runs.length, sN);
    let prev = 0;
    for (const { i, n0, k, W, c, seps } of runs) {
      const key = W + "," + c;
      let f = fid.get(key);
      if (f === undefined) { f = fid.size; fid.set(key, f); }
      if (f === fmts.length) fmts.push([W, c]);
      uv(i - prev, sGap); uv(n0, sGap); uv(k, sK); uv(f, sF);
      if (c === 2) for (const x of seps) sSep.push(x - 2);
      prev = i + k;
    }
  }
  const hb = [];
  uv(fmts.length, hb);
  for (const [W, c] of fmts) { uv(W, hb); hb.push(c); }
  for (const b of [sN, sGap, sK, sF]) uv(b.length, hb);
  return Uint8Array.from([...hb, ...sN, ...sGap, ...sK, ...sF, ...sSep]);
}

/**
 * The lnum2 zip side. @param {string[]} texts @returns {null | { texts: string[], pay: Uint8Array }}
 */
export function lnum2Hook(texts) {
  const all = [];
  const out = texts.map((t) => {
    const lines = t.split("\n");
    const runs = lnum2Runs(lines);
    all.push(runs);
    if (!runs.length) return t;
    for (const { i, n0, k, W } of runs) {
      for (let q = 0; q < k; q++) lines[i + q] = lines[i + q].slice(padStart(n0 + q, W).length + 1);
    }
    return lines.join("\n");
  });
  if (!all.some((r) => r.length)) return null; // out equals texts exactly when no text has a run
  const raw = lnum2Raw(all);
  const pay = new Uint8Array(raw.length + 1);
  pay.set(raw, 1);
  return { texts: out, pay };
}
