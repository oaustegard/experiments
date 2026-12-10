// Parity of web/rewrite.js with Python's rewriter: node test/rewrite_check.mjs [cases.json ...]
// Default cases: test/rewrite_cases.json (every MSD query and title). run/demo_export.py rewrite also writes
// out/rewrite_docs.json (the 1,241 abstracts), which is too large to commit; pass it to check those too.
import { readFileSync } from "node:fs";
import { makeRewriter } from "../web/rewrite.js";

const here = new URL("..", import.meta.url).pathname;
const rw = makeRewriter(JSON.parse(readFileSync(here + "web/rewrite.json", "utf8")));
const files = process.argv.slice(2).length ? process.argv.slice(2) : [here + "test/rewrite_cases.json"];
let bad = 0, n = 0;
for (const f of files) {
  for (const [text, want] of JSON.parse(readFileSync(f, "utf8")).cases) {
    n++;
    const got = rw(text);
    if (got !== want && bad++ < 5) console.log("MISMATCH\n  in:   " + JSON.stringify(text) + "\n  want: " + JSON.stringify(want) + "\n  got:  " + JSON.stringify(got));
  }
}
console.log(`${n - bad}/${n} identical`);
process.exit(bad ? 1 : 0);
