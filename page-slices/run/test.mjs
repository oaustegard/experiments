// node run/test.mjs DIR     DIR from render.mjs: cuts miss the text, slices cover the page once, joins and turned pages
import assert from "node:assert/strict";
import { load } from "./lib.mjs";
import { planSlices, cutGray, joinMarkdown, readSliced } from "../web/slices.js";
const dir = process.argv[2], blank = (w, h) => ({ w, h, data: new Uint8Array(w * h).fill(255) });
const dark = (g) => { let bg = g.data[0], n = 0; for (const v of g.data) n += Math.abs(v - bg) > 60; return n; };
for (const n of ["article_a", "article_b", "article_c", "table", "wide_strip", "receipt_straight", "receipt_tilted", "receipt_tilted_back", "two_columns", "wide_columns"]) {
  const { gray } = load(dir, n), s = planSlices(gray, { over: 1.6 });
  assert.ok(s.length > 1 && s[0].from === 0 && s.at(-1).to === Math.max(gray.w, gray.h), n);
  // no ink lost or doubled, but for the rules of a table that every cut crosses and the paper's own edges
  const all = dark(gray), sum = s.reduce((k, x) => k + dark(cutGray(gray, x)), 0);
  assert.ok(Math.abs(sum - all) / all < 0.02, `${n}: ${sum} of ${all}`);
}
for (const [w, h] of [[1588, 2246], [1170, 2532], [400, 47], [1200, 100], [300, 1300]]) assert.equal(planSlices(blank(w, h)), null, `${w}x${h}`);
assert.ok(planSlices(blank(1000, 9000)).every((s) => s.h <= 1600));
assert.equal(joinMarkdown(["A line that\n", "goes on.\n"]), "A line that goes on.\n");
assert.equal(joinMarkdown(["One.", "Two."]), "One.\n\nTwo.\n");
assert.equal(joinMarkdown(["# Head", "text"]), "# Head\n\ntext\n");
assert.equal(joinMarkdown(["exam-", "ple"]), "example\n");
assert.equal(joinMarkdown(["|a|b|\n|---|---|\n|1|2|", "|3|4|\n|---|---|\n|5|6|"]), "|a|b|\n|---|---|\n|1|2|\n|3|4|\n|5|6|\n");
assert.equal(joinMarkdown(["<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>", "<table><thead><tr><th>2</th></tr></thead><tbody><tr><td>3</td></tr></tbody></table>"]),
  "<table><thead><tr><th>a</th></tr></thead><tbody><tr><td>1</td></tr><tr><td>2</td></tr><tr><td>3</td></tr></tbody></table>\n");
assert.equal(joinMarkdown(["a b", "C d"], [{ vertical: false }]), "a b C d\n");
const fake = (rotation) => { let i = 0; return async (g) => ({ markdown: `P${++i}.`, lines: [{ text: `P${i}.`, box: [1, 2, 3, 4] }], blocks: [], size: [g.w, g.h], rotation, timings: { total: 5 } }); };
const up = await readSliced(blank(500, 4000), fake(0)), down = await readSliced(blank(500, 4000), fake(180));
assert.equal(up.timings.total, 5 * up.slices); assert.ok(up.lines[1].box[1] > 500 && up.markdown.startsWith("P1.")); assert.ok(down.markdown.endsWith("P1.\n"));
// one line per slice, at the slice's start on the page as it came, must land there once the page is turned
const turn = { 0: ([x, y]) => [x, y], 90: ([x, y], W) => [y, W - x], 180: ([x, y], W, H) => [W - x, H - y], 270: ([x, y], W, H) => [H - y, x] };
for (const rot of [0, 90, 180, 270]) {
  const g = blank(500, 4000), cuts = planSlices(g);
  const at = (w, h) => { const a = turn[rot]([10, 20], w, h), b = turn[rot]([60, 40], w, h); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
  const r = await readSliced(g, async (p) => ({ markdown: "x", lines: [{ box: at(p.w, p.h) }], blocks: [], rotation: rot, timings: {} }));
  const want = cuts.map((c) => { const a = turn[rot]([10, c.y + 20], 500, 4000), b = turn[rot]([60, c.y + 40], 500, 4000); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; });
  assert.deepEqual(r.lines.map((l) => l.box), rot >= 180 ? want.reverse() : want, `rotation ${rot}`);
}
console.log("ok");
