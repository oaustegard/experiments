// The page itself, driven like a person would: open a sample, drag, resize, move, click, type a range, pick values,
// add and remove columns, open files of every kind, and run the comparison. Also without WebGPU, and with bad input.
//   SAMPLES=DIR DUCKDB_DIST=DIR node run/ui.mjs ODD_DIR
import path from "node:path";
import { open } from "./browser.mjs";
const odd = process.argv[2]; let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(`${c ? "ok  " : "FAIL"} ${what}`); };
async function session(name, o, body) {
  const b = await open(o), p = b.page;
  const cf = (f, a) => p.evaluate(f, a), ready = () => p.waitForFunction(() => crossfilter.phase.value === "ready" && !crossfilter.status.value, null, { timeout: 60000 });
  const calm = async () => { await p.waitForTimeout(500); }, sel = () => cf(() => crossfilter.result.value.selected);
  const plot = (n) => p.locator(`article:has(h3:text-is("${n}")) .plot`), card = (n) => p.locator(`article:has(h3:text-is("${n}"))`);
  const drag = async (n, a, z) => { await plot(n).scrollIntoViewIfNeeded(); const q = await plot(n).boundingBox(); await p.mouse.move(q.x + q.width * a, q.y + 60); await p.mouse.down(); await p.mouse.move(q.x + q.width * z, q.y + 60, { steps: 6 }); await p.mouse.up(); await calm(); };
  const filter = (n) => cf((n) => { const i = crossfilter.table.cols.findIndex((c) => c.name === n); return crossfilter.filters.value.get(i) ?? null; }, n);
  const sql = (q) => cf(async (q) => Number((await crossfilter.table.sql(q))[0].n), q);
  console.log(name); try { await body({ b, p, cf, ready, calm, sel, plot, card, drag, filter, sql }); } catch (e) { ok(false, `${name}: ${e.message.split("\n")[0]}`); }
  ok(b.errors.length === 0, `${name}: no errors in the console${b.errors.length ? ": " + b.errors.slice(0, 2).join(" / ") : ""}`); await b.close();
}
const jobs = [
  session("sample", {}, async ({ b, p, ready, calm, sel, card, drag, filter, sql, cf, plot }) => {
    await p.goto(b.url + "/web/?engine=gpu&sample=taxi-1m"); await ready(); const N = await sel();
    ok(N === 987805, `every row passes at first (${N})`); ok(await cf(() => crossfilter.engine.label) === "GPU", "counted by the shaders");
    await drag("hour", 0.5, 0.76); let f = await filter("hour");
    ok(f.lo === 12 && f.hi === 18, `dragging picks whole hours (${JSON.stringify(f)})`);
    ok(await sel() === await sql("SELECT count(*) AS n FROM t WHERE hour >= 12 AND hour < 18"), "and the count is SQL's");
    await drag("hour", 0.75, 0.96); f = await filter("hour"); ok(f.lo === 12 && f.hi === 23, `its edge can be dragged (${JSON.stringify(f)})`);
    await drag("hour", 0.7, 0.5); f = await filter("hour"); ok(f.hi - f.lo === 11 && f.lo === 7, `the selection can be moved (${JSON.stringify(f)})`);
    await card("weekday").locator(".value").nth(0).click(); await card("weekday").locator(".value").nth(1).click(); await calm(); f = await filter("weekday");
    ok(String(f.bins) === "0,1", "two values can be picked");
    const names = await cf(() => crossfilter.table.cols.find((c) => c.name === "weekday").top.slice(0, 2));
    ok(await sel() === await sql(`SELECT count(*) AS n FROM t WHERE hour >= 7 AND hour < 18 AND weekday IN ('${names.join("','")}')`), "and the count is SQL's");
    await card("fare").locator("summary").click(); await card("fare").locator("[name=lo]").fill("12.35"); await card("fare").locator("form button").click(); await calm();
    f = await filter("fare"); ok(f.lo === 12.35 && f.hi === null, `a typed bound (${JSON.stringify(f)})`);
    const shownRows = await p.locator(".rows tbody tr").count(); ok(shownRows === 25, `${shownRows} matching rows listed`);
    ok((await p.locator(".chips li").count()) === 4, "three filters shown at the top, and Clear all");
    await plot("hour").click({ position: { x: (await plot("hour").boundingBox()).width / 2, y: 60 } }); await calm(); ok(await filter("hour") === null, "a click inside a selection clears it");
    await p.locator('.columns label:has(b:text-is("fare")) input').click(); await ready(); await calm(); ok(await card("fare").count() === 0 && await filter("fare") === null, "removing a column removes its filter");
    ok(await sel() === await sql(`SELECT count(*) AS n FROM t WHERE weekday IN ('${names.join("','")}')`), "and the count is SQL's");
    await p.locator('.columns label:has(b:text-is("fare")) input').click(); await ready(); await calm(); ok(await card("fare").count() === 1, "and it can come back");
    await p.locator(".chips button").first().click(); await calm(); ok(await sel() === N, "clearing gives every row back");
    await p.locator("button.main").click(); await p.waitForFunction(() => crossfilter.raced.value?.engines || crossfilter.raced.value?.error, null, { timeout: 60000 });
    const r = await cf(() => crossfilter.raced.value); ok(r.agree && r.engines.length === 3 && r.engines.every((e) => e.ms > 0), `the comparison ran, ${r.compared} numbers compared, ${r.differ} differ${r.error ?? ""}`); await calm(); ok(await sel() === N, "and it puts the filters back");
  }),
  session("genomics", {}, async ({ b, p, ready, calm, sel, card, filter, sql, cf }) => {
    await p.goto(b.url + "/web/?sample=clinvar"); await ready(); const N = await sel(); ok(N === await sql("SELECT count(*) AS n FROM t") && N > 4e6, `ClinVar opens (${N} rows)`);
    ok(await p.locator(".about").count() === 1, "with a note on what a row is");
    const box = card("gene").locator(".find input"); await box.fill("vhl"); await card("gene").locator(".find li").first().waitFor();
    ok(await card("gene").locator(".find li button").first().textContent() === "VHL", "searching genes puts the exact match first");
    await box.press("Enter"); await calm(); let f = await filter("gene"); ok(f.code > 61 && f.label === "VHL", `a gene without a bar can be picked (${JSON.stringify(f)})`);
    ok(await sel() === await sql("SELECT count(*) AS n FROM t WHERE gene = 'VHL'"), "and the count is SQL's");
    await card("verdict").locator(".value", { hasText: "Uncertain" }).click(); await calm();
    ok(await sel() === await sql("SELECT count(*) AS n FROM t WHERE gene = 'VHL' AND verdict = 'Uncertain'"), "with a second filter too");
    ok((await p.locator(".chips").textContent()).includes("gene: VHL"), "its name is shown at the top");
    await box.fill("brca1"); await card("gene").locator(".find li button", { hasText: /^BRCA1$/ }).click(); await calm(); f = await filter("gene"); ok(f.bins?.length === 1, "a gene with a bar selects the bar");
    ok(await sel() === await sql("SELECT count(*) AS n FROM t WHERE gene = 'BRCA1' AND verdict = 'Uncertain'"), "and the count is SQL's");
    await box.fill("no such gene"); await card("gene").locator(".find .foot").waitFor(); ok(true, "a search with no match says so");
    if (process.env.SHOTS) { await box.fill(""); await p.screenshot({ path: path.join(process.env.SHOTS, "clinvar.png"), fullPage: true }); }
  }),
  session("files", {}, async ({ b, p, ready, calm, sel, cf }) => {
    await p.goto(b.url + "/web/?engine=gpu");
    for (const [f, n] of [["odd.csv", 20011], ["odd.xlsx", 2000], ["odd.arrows", 20011], ["one-row.csv", 1], ["odd.parquet", 20011]]) {
      if (await p.locator("details.another:not([open])").count()) await p.locator("details.another summary").click();
      await p.setInputFiles("input[type=file]", path.join(odd, f)); await p.waitForFunction((n) => crossfilter.phase.value === "ready" && !crossfilter.status.value && crossfilter.result.value?.selected === n, n, { timeout: 40000 }); await calm();
      ok(await sel() === n && (await p.locator(".card").count()) > 1, `${f} opens (${await p.locator(".card").count()} charts)`);
    }
    if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, "odd.png"), fullPage: true });
  }),
  session("bad input", {}, async ({ b, p, ready, cf }) => {
    await p.goto(b.url + "/web/"); await p.waitForSelector(".samples");
    await p.setInputFiles("input[type=file]", { name: "x.parquet", mimeType: "", buffer: Buffer.from("this is not parquet") }); await p.waitForSelector(".problem", { timeout: 40000 });
    ok(true, "a broken file says: " + await p.locator(".problem").innerText());
    await p.fill("#url", "https://no-such-host.invalid/data.csv"); await p.click("form button"); await p.waitForFunction(() => /no-such-host/.test(document.querySelector(".problem")?.textContent), null, { timeout: 20000 });
    ok(true, "an unreachable address says: " + await p.locator(".problem").innerText());
    b.errors.length = 0;                                   // both were logged as errors, on purpose
    await p.setInputFiles("input[type=file]", { name: "x.csv", mimeType: "", buffer: Buffer.from("a,b\n1,x\n2,y\n") }); await ready(); ok(await p.locator(".problem").count() === 0, "and a good file after them opens");
  }),
  session("software WebGPU", {}, async ({ b, p, ready, cf }) => {
    await p.goto(b.url + "/web/?sample=taxi-1m"); await ready(); ok(await cf(() => crossfilter.engine.label) === "JavaScript", "a software adapter is passed over for JavaScript");
  }),
  session("no WebGPU", { gpu: false, viewport: { width: 390, height: 780 } }, async ({ b, p, ready, sel, drag, sql, cf }) => {
    await p.addInitScript(() => Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }));
    await p.goto(b.url + "/web/?sample=taxi-1m"); await ready(); await drag("miles", 0.2, 0.6); const f = await cf(() => [...crossfilter.filters.value.values()][0]);
    ok(await cf(() => crossfilter.engine.label) === "JavaScript" && await sel() === await sql(`SELECT count(*) AS n FROM t WHERE miles >= ${f.lo}::DOUBLE AND miles < ${f.hi}::DOUBLE`), "JavaScript counts instead, and agrees with SQL");
  }),
];
await Promise.all(jobs);
console.log(bad ? `${bad} failures` : "all passed"); process.exit(bad ? 1 : 0);
