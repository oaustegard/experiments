// node web/tags/consume_test.mjs : several words typed in one go become chips (picker.js consume()).
import { readFileSync } from "node:fs";
import { loadIndex, consume, offered } from "./picker.js";
const here = new URL(".", import.meta.url);
const buf = readFileSync(new URL("tags.bin", here)), vocab = JSON.parse(readFileSync(new URL("vocab.json", here)));
const offerList = vocab.offer; delete vocab.offer;   // logic over the whole vocabulary; the filter is checked last
const ix = loadIndex(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), vocab);
const names = (rows) => rows.map((r) => ix.names[r]);
let fails = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
// typing character by character, as the input event sees it
function type(text) {
  let rows = [], val = "";
  for (const ch of text) { val += ch; const { taken, rest } = consume(ix, rows, val); rows = [...rows, ...taken]; val = rest; }
  return { rows: names(rows), rest: val };
}
let r = type("cat ginger tongue out");
ok(r.rows.join("|") === "cat|ginger" && r.rest === "tongue out" && offered(ix, ix.names.map((_, i) => i).filter((i) => r.rows.includes(ix.names[i])), r.rest).length > 0,
   `"cat ginger tongue out" -> chips ${r.rows} + text "${r.rest}" still offered`);
r = type("dog golden retriever");
ok(r.rows.join("|") === "dog" && r.rest === "golden retriever", `"dog golden retriever" keeps the breed whole: ${r.rows} + "${r.rest}"`);
r = type("dog golden retriever ");
ok(r.rows.join("|") === "dog|golden retriever" && r.rest === "", `trailing space commits the breed: ${r.rows}`);
r = type("cat, black, green eyes ");
ok(r.rows.join("|") === "cat|black|green eyes", `commas work: ${r.rows}`);
r = type("cat zebra");
ok(r.rows.join("|") === "cat" && r.rest === "zebra", `an unknown word stays as text: ${r.rows} + "${r.rest}"`);
r = type("cat dog ");
ok(r.rows.join("|") === "cat" && r.rest === "dog ", `a second species is not added: ${r.rows} + "${r.rest}"`);
// the offer filter: only the tags the trained model follows are offered or taken from typed text
{
  const ixo = loadIndex(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { ...vocab, offer: offerList });
  const cat = [ixo.names.indexOf("cat")];
  const off = offered(ixo, cat, "").map((o) => o.name);
  ok(off.length > 0 && off.every((n) => offerList.includes(n)), `offered after cat are all in the offer list (${off.length})`);
  ok(!off.includes("green eyes") && !offered(ixo, cat, "tongue").length, "green eyes and tongue out are not offered");
  const { taken, rest } = consume(ixo, cat, "tongue out ");
  ok(!taken.length && rest === "tongue out ", "typed text does not take a tag outside the offer list");
}
console.log(fails ? `${fails} failed` : "all ok");
process.exit(fails ? 1 : 0);
