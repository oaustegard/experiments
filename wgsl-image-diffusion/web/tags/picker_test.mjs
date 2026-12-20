// node web/tags/picker_test.mjs  (from the project root or anywhere): checks the index against numpy's counts.
// Expected counts come from results/tags/afhq_tags.npz via python3 -I, computed over the same random tag sets.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadIndex, count, offered, canAdd, weights, demoClass, parseTags, formatTags, MIN, MULTI } from "./picker.js";

const here = dirname(fileURLToPath(import.meta.url));
const buf = readFileSync(join(here, "tags.bin"));
const vocab = JSON.parse(readFileSync(join(here, "vocab.json"), "utf8"));
delete vocab.offer;   // the logic over the whole vocabulary; consume_test.mjs checks the offer filter
const ix = loadIndex(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), vocab);
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL", m); } };

// seeded rng
let s = 12345; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);

// random tag sets: any rows (not slot-constrained), size 1..4, so counts are checked beyond the picker's own rules
const sets = [];
for (let i = 0; i < 40; i++) {
  const k = 1 + ((rnd() * 4) | 0), r = new Set();
  while (r.size < k) r.add((rnd() * ix.T) | 0);
  sets.push([...r]);
}
const want = JSON.parse(execFileSync("python3", ["-I", "-c", `
import json, sys, numpy as np
M = np.load(sys.argv[1])["tags"].astype(bool)
print(json.dumps([int(M[:, s].all(1).sum()) for s in json.loads(sys.argv[2])]))`,
  join(here, "..", "..", "results", "tags", "afhq_tags.npz"), JSON.stringify(sets)]).toString());
sets.forEach((r, i) => ok(count(ix, r) === want[i], `count ${r} js ${count(ix, r)} numpy ${want[i]}`));
ok(count(ix, []) === 15803, "empty count is all photos");
ok(ix.names.every((n, i) => count(ix, [i]) === vocab.counts[i]), "single-tag counts equal vocab counts");

// offered tags: never below MIN, never a full slot, count equals the count of the extended set
let offeredChecked = 0;
for (let t = 0; t < 60; t++) {
  const rows = [];
  for (let step = 0; step < 6; step++) {
    const list = offered(ix, rows, "");
    for (const o of list) {
      ok(o.count >= MIN, `offered ${o.name} count ${o.count} < MIN`);
      ok(o.count === count(ix, [...rows, o.row]), `offered count ${o.name}`);
      ok(!rows.includes(o.row), "offered a chosen tag");
      ok(rows.filter((r) => ix.slots[r] === o.slot).length < (MULTI[o.slot] || 1), `slot full yet offered ${o.name}`);
      offeredChecked++;
    }
    // and nothing left out: every tag not offered is a chosen/full-slot one, or has count < MIN
    const have = new Set(list.map((o) => o.row));
    for (let r = 0; r < ix.T; r++) if (!have.has(r) && !rows.includes(r)) ok(!canAdd(ix, rows, r), `${ix.names[r]} withheld though addable`);
    if (!list.length) break;
    rows.push(list[(rnd() * list.length) | 0].row);
    ok(count(ix, rows) >= MIN, "chosen sequence fell below MIN");
  }
}
console.log(`offered entries checked: ${offeredChecked}`);

// slot rules
const row = (n) => ix.row.get(n);
ok(!canAdd(ix, [row("cat")], row("dog")), "second species refused");
ok(offered(ix, [row("cat")], "").every((o) => o.slot !== "species"), "species slot closed after species chosen");
const cols = ix.names.filter((_, i) => ix.slots[i] === "colors").map(row);
const c3 = [];
for (const c of cols) if (canAdd(ix, c3, c) && c3.length < 3) c3.push(c);
ok(c3.length === 3, "three colours fit");
ok(offered(ix, c3, "").every((o) => o.slot !== "colors"), "no fourth colour offered");
ok(canAdd(ix, [], row("cat")), "cat addable alone");
// cat and tiger never co-occur enough
ok(!canAdd(ix, [row("tiger")], row("golden retriever")), "tiger + golden retriever refused");

// ordering: slot order, then count desc; typing narrows
const all = offered(ix, [], "");
const so = (o) => ix.slotOrder.indexOf(o.slot);
ok(all.every((o, i) => i === 0 || so(all[i - 1]) < so(o) || (so(all[i - 1]) === so(o) && all[i - 1].count >= o.count)), "order slot then count");
ok(all[0].name === "cat" && all[0].count === 5546, "cat first with 5546");
const g = offered(ix, [], "gin");
ok(g.length === 1 && g[0].name === "ginger" && g[0].count === vocab.counts[row("ginger")], "typing 'gin' offers ginger");
ok(offered(ix, [], "eyes").every((o) => o.name.includes("eyes")), "substring filter");
ok(offered(ix, [], "zzz").length === 0, "no match is empty");

// weights, demo mapping, url round trip
const w = weights(ix, [row("cat"), row("ginger")]);
ok(w.length === ix.T + 1 && w[row("cat")] === 1 && w[row("ginger")] === 1 && w.reduce((a, b) => a + b) === 2, "weights");
const w0 = weights(ix, []);
ok(w0[ix.T] === 1 && w0.reduce((a, b) => a + b) === 1, "empty prompt is the null row");
ok(demoClass(ix, [row("cat")]) === 0 && demoClass(ix, [row("dog")]) === 1 && demoClass(ix, [row("wolf"), row("tan")]) === 2 && demoClass(ix, [row("tan")]) === 3, "demo class");
const p = [row("dog"), row("golden"), row("tongue out")];
ok(JSON.stringify(parseTags(ix, formatTags(ix, p))) === JSON.stringify(p), "tags round trip");
ok(parseTags(ix, "cat,dog,nonsense,tiger").length === 1, "parse drops invalid");
console.log(`${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
