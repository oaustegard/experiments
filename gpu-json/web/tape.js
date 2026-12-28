// The same tape on the CPU: buildTape is a plain JavaScript parser that writes it (the reference the GPU is
// checked against, and the like-for-like baseline), and toJS turns a tape into the value JSON.parse returns.
const td = new TextDecoder();
const MASK = 0x1fffffff, FLAG = 0x20000000;

const CLASS = new Uint8Array(256);            // 1 whitespace, 2 { [, 3 } ], 4 comma, 5 colon, 6 quote, 0 scalar
for (const c of [32, 9, 10, 13]) CLASS[c] = 1;
CLASS[123] = CLASS[91] = 2; CLASS[125] = CLASS[93] = 3; CLASS[44] = 4; CLASS[58] = 5; CLASS[34] = 6;
const ESC = new Uint8Array(256);
for (const c of '"\\/bfnrt') ESC[c.charCodeAt(0)] = 1;
const HEX = new Uint8Array(256);
for (const c of "0123456789abcdefABCDEF") HEX[c.charCodeAt(0)] = 1;

export function buildTape(b) {
  const N = b.length;
  let cap = Math.max(64, N >> 3), t0 = new Uint32Array(cap), t1 = new Uint32Array(cap), n = 0;
  let stack = new Uint32Array(64), sp = 0, obj = false;
  // want: 0 value, 1 value or ], 2 key or }, 3 key, 4 colon, 5 comma or close, 6 nothing
  let want = 0, p = 0;
  const bad = (what) => { throw new SyntaxError(`JSON: ${what} at byte ${p}`); };
  const done = () => (sp ? 5 : 6);
  for (;;) {
    while (p < N && CLASS[b[p]] === 1) p++;
    if (p >= N) break;
    if (n === cap) {
      cap *= 2;
      let x = new Uint32Array(cap); x.set(t0); t0 = x;
      x = new Uint32Array(cap); x.set(t1); t1 = x;
    }
    const c = b[p], k = CLASS[c];
    if (k === 6) {
      if (want > 3) bad("unexpected string");
      const a = p++;
      for (;;) {
        const x = b[p];
        if (x === 34) break;
        if (x === 92) {
          const y = b[p + 1];
          if (y === 117) {
            if (!(HEX[b[p + 2]] && HEX[b[p + 3]] && HEX[b[p + 4]] && HEX[b[p + 5]])) bad("bad escape");
            p += 6;
          } else if (ESC[y]) p += 2; else bad("bad escape");
        } else if (x < 32 || p >= N) bad("control character or end of text in string");
        else p++;
      }
      p++;
      t0[n] = (4 << 29 | a) >>> 0;
      if (want >= 2) { t1[n] = p | FLAG; want = 4; } else { t1[n] = p; want = done(); }
      n++;
    } else if (k === 0) {
      if (want > 1) bad("unexpected scalar");
      const a = p;
      let f = 0;
      if (c === 45 || (c >= 48 && c <= 57)) {
        f = 4;
        if (c === 45) p++;
        if (b[p] === 48) p++;
        else { const s = p; while (b[p] >= 48 && b[p] <= 57) p++; if (p === s) bad("bad number"); }
        if (b[p] === 46) { f = 5; const s = ++p; while (b[p] >= 48 && b[p] <= 57) p++; if (p === s) bad("bad number"); }
        if ((b[p] | 32) === 101) {
          f = 5; p++;
          if (b[p] === 43 || b[p] === 45) p++;
          const s = p; while (b[p] >= 48 && b[p] <= 57) p++; if (p === s) bad("bad number");
        }
      } else if (c === 116 && b[p + 1] === 114 && b[p + 2] === 117 && b[p + 3] === 101) { f = 3; p += 4; }
      else if (c === 102 && b[p + 1] === 97 && b[p + 2] === 108 && b[p + 3] === 115 && b[p + 4] === 101) { f = 2; p += 5; }
      else if (c === 110 && b[p + 1] === 117 && b[p + 2] === 108 && b[p + 3] === 108) { f = 1; p += 4; }
      else bad("bad literal");
      if (p < N && CLASS[b[p]] === 0) bad("bad scalar");
      t0[n] = (5 << 29 | a) >>> 0; t1[n++] = p | f << 29;
      want = done();
    } else if (k === 2) {
      if (want > 1) bad("unexpected bracket");
      if (sp === stack.length) { const x = new Uint32Array(sp * 2); x.set(stack); stack = x; }
      stack[sp++] = n;
      obj = c === 123;
      t0[n++] = (obj ? 0 : 1 << 29) | p; p++;
      want = obj ? 2 : 1;
    } else if (k === 3) {
      const isObj = c === 125;
      if (!sp || isObj !== obj || !(want === 5 || want === (obj ? 2 : 1))) bad("unexpected closing bracket");
      const o = stack[--sp];
      t0[n] = ((isObj ? 2 : 3) << 29 | p) >>> 0; p++;
      t1[n] = o; t1[o] = n++;
      if (sp) obj = t0[stack[sp - 1]] >>> 29 === 0;
      want = done();
    } else if (k === 4) { if (want !== 5) bad("unexpected comma"); want = obj ? 3 : 0; p++; }
    else { if (want !== 4) bad("unexpected colon"); want = 0; p++; }
  }
  if (want !== 6) bad("unexpected end");
  return { n, t0: t0.subarray(0, n), t1: t1.subarray(0, n) };
}

const chars = new Array(32);
export function stringAt(b, a, e) {           // bytes [a, e) between the quotes
  if (e - a <= 32) {
    let i = a;
    for (; i < e; i++) { const c = b[i]; if (c === 92 || c > 127) break; chars[i - a] = c; }
    if (i === e) { chars.length = e - a; return String.fromCharCode.apply(null, chars); }
  }
  const s = td.decode(b.subarray(a, e));
  return s.includes("\\") ? JSON.parse(`"${s}"`) : s;
}
export function numberAt(b, a, e, flag) {
  if (flag === 4 && e - a < 16) {
    let p = a, v = 0;
    const neg = b[p] === 45;
    if (neg) p++;
    for (; p < e; p++) v = v * 10 + b[p] - 48;
    return neg ? -v : v;
  }
  let s = "";
  if (e - a > 1000) return Number(td.decode(b.subarray(a, e)));
  for (let p = a; p < e; p++) s += String.fromCharCode(b[p]);
  return Number(s);
}

export function toJS(b, { n, t0, t1 }) {
  const stack = [];
  let cur = null, key = null, root;
  for (let i = 0; i < n; i++) {
    const w = t0[i], kind = w >>> 29, a = w & MASK;
    let v;
    if (kind === 4) {
      const e = t1[i];
      v = stringAt(b, a + 1, (e & MASK) - 1);
      if (e & FLAG) { key = v; continue; }
    } else if (kind === 5) {
      const e = t1[i], f = e >>> 29;
      v = f >= 4 ? numberAt(b, a, e & MASK, f) : f === 1 ? null : f === 3;
    } else if (kind >= 2) { cur = stack.pop(); continue; }
    else v = kind === 0 ? {} : [];
    if (cur === null) root = v;
    else if (key === null) cur.push(v);
    else {
      if (key === "__proto__") Object.defineProperty(cur, key, { value: v, enumerable: true, configurable: true, writable: true });
      else cur[key] = v;
      key = null;
    }
    if (kind < 2) { stack.push(cur); cur = v; }
  }
  return root;
}
