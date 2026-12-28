// Test documents: seeded random JSON, and broken copies of it. Shared by the Node and browser checks.
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const STR = ["", "a", "price", "x\\n", "\\\\", "\\\"", "\\\\\\\"", "\\u00e9", "\\ud83d\\ude00", "é", "日本", "😀", ",", ":", "[", "}", "{\\\"a\\\":1}", "tab\\t", "/", "\\/", "__proto__", "0123456789012345678901234567890123456789"];
const NUM = ["0", "-0", "1", "-1", "12", "3.25", "-0.5", "1e3", "1E-2", "2.5e+10", "123456789012345678901234567890", "0.1", "1e-400", "9007199254740993", "1.7976931348623157e308", "0.000001", "100"];
export function randomDoc(r, budget, pretty) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  const ws = () => (pretty ? pick(["", " ", "\n", "\t", "  \r\n   ", "            "]) : "");
  const str = () => {
    let s = "";
    for (let k = Math.floor(r() * 4); k >= 0; k--) s += pick(STR);
    if (r() < 0.02) s += "\\\\".repeat(Math.floor(r() * 100));
    if (r() < 0.005) s += "z".repeat(Math.floor(r() * 3000));
    return `"${s}"`;
  };
  let left = budget;
  const val = (d) => {
    left--;
    const x = r();
    if (left <= 0 || x < 0.45 && d > 0) return x < 0.2 || left <= 0 && x < 0.5 ? str() : x < 0.38 ? pick(NUM) : pick(["true", "false", "null"]);
    const obj = r() < 0.5, k = Math.floor(r() * (d === 0 ? budget : 8)), items = [];
    for (let i = 0; i < k && left > 0; i++) items.push(ws() + (obj ? str() + ws() + ":" + ws() : "") + val(d + 1) + ws());
    return (obj ? "{" : "[") + (items.length ? items.join(",") : ws()) + (obj ? "}" : "]");
  };
  return ws() + val(0) + ws();
}
const BITS = ["\"", "\\", ",", ":", "{", "}", "[", "]", " ", "1", "-", ".", "e", "t", "null", "\"a\"", "\u0001", "\n", "+", "0", "\\u12", "é"];
export function mutate(r, s) {
  for (let k = 1 + Math.floor(r() * 2); k > 0; k--) {
    const i = Math.floor(r() * (s.length + 1)), x = r();
    if (x < 0.35) s = s.slice(0, i) + s.slice(i + 1 + Math.floor(r() * 3));
    else if (x < 0.7) s = s.slice(0, i) + BITS[Math.floor(r() * BITS.length)] + s.slice(i);
    else if (x < 0.95) s = s.slice(0, i) + BITS[Math.floor(r() * BITS.length)] + s.slice(i + 1);
    else s = s.slice(0, i);
  }
  return s;
}
// Shapes aimed at the seams: 32-byte blocks, 128-byte lanes, 16 KB partitions, the tree's levels.
export function seamDocs() {
  const out = [], P = 16384;
  for (const at of [31, 32, 33, 127, 128, 129, P - 2, P - 1, P, P + 1]) {
    const pad = " ".repeat(at);
    out.push([`escape at ${at}`, " ".repeat(Math.max(0, at - 3)) + `["\\"",28]`]);
    out.push([`backslashes ending at ${at}`, `["` + "\\\\".repeat(Math.floor(at / 2)) + `",1]`]);
    out.push([`odd backslashes to ${at}`, `["` + "\\\\".repeat(Math.floor(at / 2)) + `\\"",1]`]);
    out.push([`scalar across ${at}`, " ".repeat(Math.max(0, at - 4)) + `[123456,true]`]);
    out.push([`unicode escape across ${at}`, " ".repeat(Math.max(0, at - 4)) + `["\\u12aF"]`]);
    out.push([`bad unicode escape across ${at}`, " ".repeat(Math.max(0, at - 4)) + `["\\u12xF"]`]);
    out.push([`separators split at ${at}`, `[1,` + pad + `,2]`]);
    out.push([`comma then gap ${at}`, `[1,` + pad + `2]`]);
    out.push([`no comma, gap ${at}`, `[1` + pad + ` 2]`]);
    out.push([`string of ${at}`, `{"k":"${"s".repeat(at)}"}`]);
    out.push([`length exactly ${at + 1}`, " ".repeat(at) + "7"]);
    out.push([`unterminated ${at}`, `["${"s".repeat(at)}`]);
  }
  for (const d of [1, 3, 4, 5, 64, 255, 256, 257, 5000, 70000]) {
    out.push([`depth ${d}`, "[".repeat(d) + "]".repeat(d)]);
    out.push([`depth ${d}, one short`, "[".repeat(d) + "]".repeat(d - 1)]);
    out.push([`depth ${d}, one over`, "[".repeat(d) + "]".repeat(d + 1)]);
    out.push([`depth ${d} with commas on the way out`, `{"a":[`.repeat(d) + "1" + `],"b":2}`.repeat(d)]);
    out.push([`depth ${d}, wrong bracket`, `{"a":[`.repeat(d) + "1" + `],"b":2}`.repeat(d - 1) + `],"b":2]`]);
  }
  out.push(["wide array", "[" + "1,".repeat(300000) + "1]"]);
  out.push(["wide object, last key bad", "{" + `"a":[1],`.repeat(60000) + `2}`]);
  out.push(["wide array of objects", "[" + `{"a":1,"b":[1,2]},`.repeat(40000) + "{}]"]);
  out.push(["object member in a wide array", "[" + `{"a":1},`.repeat(40000) + `"a":1]`]);
  out.push(["long number", "[" + "1".repeat(40000) + "." + "5".repeat(40000) + "]"]);
  return out;
}
// Every container of up to `max` members: 2 openers x 9 member shapes per place x 2 closers (3 members: 3,276 texts, 4: 29,520).
// Includes a member of the wrong shape between right ones, [1,"a":2,3], which has 9 tokens: too long for enumerating tokens.
const MEMBERS = ["1", `"a"`, "{}", "[]", `{"a":1}`, "[1]", `"a":1`, `"a":{"a":1}`, `"a":[1]`];
export function* memberTexts(max) {
  for (let n = 1; n <= max; n++) for (let c = 0; c < 9 ** n; c++) {
    const m = []; for (let k = 0, x = c; k < n; k++, x = Math.floor(x / 9)) m.push(MEMBERS[x % 9]);
    for (const o of "[{") for (const e of "]}") yield o + m.join(",") + e;
  }
}
