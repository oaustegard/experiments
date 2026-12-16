// The characters where web/uprops.js's approximation differs from Python (run/unicode_props.py's
// output), written as {char: flags}.  node run/unicode_exceptions.mjs PROPS.json OUT.json
import fs from "node:fs";
import { approxFlags } from "../web/uprops.js";
const [src, dst] = process.argv.slice(2);
const props = JSON.parse(fs.readFileSync(src, "utf8"));
const exc = {}, bits = {};
for (const [c, want] of Object.entries(props)) {
  const got = approxFlags(c);
  if (want === got) continue;
  exc[c] = want;
  for (let b = 1; b <= 16384; b <<= 1) if ((want ^ got) & b) bits[b] = (bits[b] ?? 0) + 1;
}
fs.writeFileSync(dst, JSON.stringify(exc));
console.log(Object.keys(props).length, "chars,", Object.keys(exc).length, "exceptions; by bit", bits);
