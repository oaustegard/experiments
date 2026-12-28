// The GPU parser against tape.js, in a page: same accept or reject, same tape word for word, the same columns, and
// the blog's string states against its state machine run in order. Returns counts; logs the first failures.
export async function runChecks({ files = [], fuzz = 0, seed = 7, seams = false, all = 0, members = 0 }) {
  const { GpuJson, deviceDescriptor } = await import(new URL("../web/gpujson.js", import.meta.url));
  const { buildTape } = await import(new URL("../web/tape.js", import.meta.url));
  const { rng, randomDoc, mutate, seamDocs, memberTexts } = await import(new URL("./docs.js", import.meta.url));
  const ad = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  const dev = await ad.requestDevice(deviceDescriptor(ad));
  dev.addEventListener("uncapturederror", (e) => console.log("GPU error: " + e.error.message));
  const gj = await GpuJson.create(dev), enc = new TextEncoder();
  const st = { adapter: `${ad.info.vendor} ${ad.info.architecture}`, valid: 0, invalid: 0, bad: 0, blog: 0, column: 0 };
  const fail = (name, why, b) => { if (++st.bad < 15) console.log(`FAIL ${name}: ${why} | ${JSON.stringify(new TextDecoder().decode(b.subarray(0, 150)))}`); };
  async function check(name, b) {
    let want = null, got = null, ge = null, we = null;
    try { want = buildTape(b); } catch (e) { we = e; }
    try { got = await gj.parse(b); } catch (e) { ge = e; if (!(e instanceof SyntaxError)) return fail(name, e.message, b); }
    want ? st.valid++ : st.invalid++;
    if (!want !== !got) return fail(name, `CPU ${we?.message ?? "ok"}, GPU ${ge?.message ?? "ok"}`, b);
    if (!want) return;
    if (want.n !== got.n) return fail(name, `${got.n} tokens, want ${want.n}`, b);
    for (let i = 0; i < want.n; i++) if (want.t0[i] !== got.t0[i] || want.t1[i] !== got.t1[i])
      return fail(name, `token ${i}: ${got.t0[i].toString(16)} ${got.t1[i].toString(16)}, want ${want.t0[i].toString(16)} ${want.t1[i].toString(16)}`, b);
  }
  // the blog's string states, against its own state machine run in order
  async function blog(name, b) {
    const s = await gj.blogStates(b);
    let x = 0;
    for (let i = 0; i < b.length; i++) {
      if (s[i] !== x) return fail(name, `blog state ${s[i]} at byte ${i}, want ${x}`, b);
      x = x === 0 ? +(b[i] === 34) : x === 1 ? (b[i] === 34 ? 0 : b[i] === 92 ? 2 : 1) : 1;
    }
    st.blog++;
  }
  async function column(name, b, key) {
    let v; try { v = JSON.parse(new TextDecoder().decode(b)); } catch { return; }
    const want = [];
    // document order with duplicates needs the tape, not the parsed object
    const t = buildTape(b), txt = (i) => new TextDecoder().decode(b.subarray((t.t0[i] & 0x1fffffff) + (t.t0[i] >>> 29 === 4 ? 1 : 0), (t.t1[i] & 0x1fffffff) - (t.t0[i] >>> 29 === 4 ? 1 : 0)));
    for (let i = 0; i < t.n; i++) if (t.t0[i] >>> 29 === 4 && t.t1[i] >>> 29 === 1 && txt(i) === key) want.push(t.t0[i + 1] >>> 29 === 5 && t.t1[i + 1] >>> 29 >= 4 ? Number(txt(i + 1)) : NaN);
    let got; try { got = await gj.column(b, key); } catch (e) { return fail(name, `column ${key}: ${e.message}`, b); }
    if (got.length !== want.length || want.some((x, i) => !Object.is(x, got[i]))) return fail(name, `column ${key}: ${[...got.slice(0, 5)]} (${got.length}), want ${want.slice(0, 5)} (${want.length})`, b);
    st.column += want.length;
  }
  await blog("the blog's example", enc.encode(`["6\\"", 28]`));
  const read = await Promise.all(files.map(async (f) => [f, new Uint8Array(await (await fetch(f)).arrayBuffer())]));
  for (const [f, b] of read) { await check(f, b); if (f.startsWith("/data/")) { await blog(f, b); for (const k of ["id", "type", "price", "retweet_count", "start", "geometry"]) await column(f, b, k); } }
  if (seams) for (const [n, s] of seamDocs()) await check(n, enc.encode(s));
  if (members) for (const t of memberTexts(members)) await check(t, enc.encode(t));
  const T = ["{", "[", "}", "]", '"a"', "1", ",", ":"];
  for (let len = 0; all && len <= all; len++) for (let c = 0; c < 8 ** len; c++) {
    let t = ""; for (let k = 0, x = c; k < len; k++, x >>= 3) t += T[x & 7] + " ";
    await check(t, enc.encode(t));
  }
  const r = rng(seed);
  for (let i = 0; i < fuzz; i++) {
    const s = randomDoc(r, 1 + Math.floor(r() ** 4 * 2000), r() < 0.5), b = enc.encode(s);
    await check(`random ${i}`, b);
    await check(`mutated ${i}`, enc.encode(mutate(r, s)));
    if (i % 10 === 0) { await blog(`random ${i}`, b); for (const k of ["a", "price", ""]) await column(`random ${i}`, b, k); }
  }
  return st;
}
