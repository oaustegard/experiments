// One-off generator: compares web/uprops.js approxFlags with Python's bits (props.json) for every code point.
import { readFileSync, writeFileSync } from "node:fs";
import { approxFlags } from "/home/user/experiments/pleias-ocr/web/uprops.js";
const P = JSON.parse(readFileSync(process.argv[2], "utf8"));
const MASK = 1 | 2 | 4 | 8 | 16 | 32768 | 65536; // the bits pytext.js reads
const out = {}; let n = 0;
for (let cp = 0; cp < 0x110000; cp++) {
  if (cp >= 0xd800 && cp <= 0xdfff) continue;
  const c = String.fromCodePoint(cp);
  const py = P.flags[c] ?? 0;
  if ((approxFlags(c) & MASK) !== (py & MASK)) { out[c] = py; n++; }
}
writeFileSync(process.argv[3], JSON.stringify({ flags: out, combining: P.combining }));
console.log("exceptions", n);
