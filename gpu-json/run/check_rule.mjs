// The neighbour-only grammar rule of the `grammar` shader, ported line for line, against JSON.parse on every sequence
// of up to 7 tokens from { } [ ] , : "a" 1 (2.4 million texts) and every container of up to 4 members (29,520).
// Also checks tape.js on the same texts, except the 2.1 million of length 7.
import { buildTape } from "../web/tape.js";
import { memberTexts } from "./docs.js";
const T = ["{", "[", "}", "]", '"a"', "1", ",", ":"], KIND = [0, 1, 2, 3, 4, 5];
const MAX = Number(process.argv[2] ?? 7);
function rule(seq) {
  const kind = [], sep = [], depth = [], t1 = [];
  let s = 0, d = 0;
  for (const x of seq) {
    if (x >= 6) { if (s) return false; s = x - 5; continue; }              // emit: two separators in a row
    kind.push(KIND[x]); sep.push(s); depth.push(d); s = 0;
    if (x < 2) d++; else if (x < 4) d--;
  }
  const n = kind.length;
  if (!n || d || s) return false;
  for (let i = 0; i < n; i++) if (kind[i] === 2 || kind[i] === 3) {         // match
    if (depth[i] <= 0) return false;
    let p = i - 1; while (p >= 0 && depth[p] >= depth[i]) p--;
    if (p < 0) return false;
    t1[i] = p; t1[p] = i;
  }
  const colonAfter = (i) => i + 1 < n && sep[i + 1] === 2;
  const claim = (i) => (i === 0 ? 2 : sep[i] === 2 || (kind[i] === 4 && colonAfter(i)) ? 0 : 1);
  for (let i = 0; i < n; i++) {
    const k = kind[i], key = k === 4 && colonAfter(i), closes = k === 2 || k === 3;
    let ok;
    if (i === 0) ok = sep[i] === 0 && !closes && !key;
    else {
      const prev = kind[i - 1];
      if (prev < 2) ok = sep[i] === 0 && (closes ? k === prev + 2 : key === (prev === 0));
      else if (sep[i] === 2) ok = prev === 4 && !closes && !key;
      else {
        ok = sep[i] === (closes ? 0 : 1);
        if (ok) {
          const last = prev < 4 ? t1[i - 1] : i - 1;
          ok = last < i && (closes ? claim(last) + 2 === k : claim(last) === (key ? 0 : 1));
        }
      }
    }
    if (!ok) return false;
  }
  return true;
}
const enc = new TextEncoder();
let total = 0, valid = 0, bad = 0;
function check(seq, text) {
  let want = true; try { JSON.parse(text); } catch { want = false; }
  total++; valid += want;
  const a = rule(seq);
  let b = a;
  if (seq.length !== 7) { b = true; try { buildTape(enc.encode(text)); } catch { b = false; } }
  if (a !== want || b !== want) if (++bad < 10) console.log("FAIL", text, { want, rule: a, tape: b });
}
for (let len = 0; len <= MAX; len++) for (let c = 0; c < 8 ** len; c++) {
  const seq = []; for (let k = 0, x = c; k < len; k++, x >>= 3) seq.push(x & 7);
  check(seq, seq.map((x) => T[x]).join(" "));
}
console.log(`${total} token sequences, ${valid} valid, ${bad} disagree`);
const before = total, ok = valid;
for (const t of memberTexts(4)) check(t.match(/"a"|./g).map((x) => T.indexOf(x)), t);
console.log(`${total - before} containers of up to 4 members, ${valid - ok} valid, ${bad} disagree in all`);
process.exit(bad ? 1 : 0);
