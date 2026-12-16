// Range coder tests. Oracle: 400 streams from range.c (ref/gen_range.py, jail output), path in env RANGE_VEC.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import readline from "node:readline";
import { RangeEncoder, RangeDecoder, bstar, scaled, TOTAL } from "../../web/codec/range.js";

const VEC = process.env.RANGE_VEC || "/tmp/claude-0/s/594450070967/scratchpad/d2/range_vec.jsonl";
const state = (d) => [d.low, d.high, d.code, d.pos, d.trail];

test("vectors from range.c: encoder, decoder, bstar, refusals (400 streams)", async (t) => {
  if (!fs.existsSync(VEC)) { t.skip(`vectors file absent: ${VEC} (set RANGE_VEC)`); return; }
  let streams = 0, steps = 0, refused = 0;
  const rl = readline.createInterface({ input: fs.createReadStream(VEC) });
  for await (const line of rl) {
    const v = JSON.parse(line);
    streams++;
    const e = new RangeEncoder();
    for (let i = 0; i < v.lo.length; i++) e.narrow(v.lo[i], v.hi[i]);
    const [data, pad] = e.finish();
    assert.equal(Buffer.from(data).toString("hex"), v.data, `stream ${streams} bytes`);
    assert.equal(pad, v.pad, `stream ${streams} padding`);
    const d = new RangeDecoder(data, pad);
    for (let i = 0; i < v.lo.length; i++) {
      const [w, p] = d.window();
      steps++;
      assert.deepEqual([w, p], v.win[i], `stream ${streams} step ${i} window`);
      const b = bstar(w, p);
      assert.ok(v.lo[i] <= b && b < v.hi[i], `bstar outside, stream ${streams} step ${i}`);
      assert.ok(scaled(b, w) <= p && !(b + 1 < TOTAL && scaled(b + 1, w) <= p), `bstar maximal ${streams}/${i}`);
      const s0 = state(d);
      if (v.hi[i] + 2 <= TOTAL) assert.equal(d.accept(v.hi[i], v.hi[i] + 2), false, "disjoint above accepted");
      if (v.lo[i] >= 2) assert.equal(d.accept(v.lo[i] - 2, v.lo[i]), false, "disjoint below accepted");
      refused += 2;
      assert.deepEqual(state(d), s0, "refusal changed state");
      assert.ok(d.accept(v.lo[i], v.hi[i]), `true interval refused ${streams}/${i}`);
    }
  }
  assert.equal(streams, 400);
  console.log(`# ${streams} streams, ${steps} steps, ${refused} refusals`);
});

test("round trip on random intervals (no vectors file)", () => {
  let x = 123456789; // xorshift32, deterministic
  const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; };
  const below = (n) => Math.floor((rnd() / 4294967296) * n);
  for (let s = 0; s < 50; s++) {
    const n = 1 + below(2000), lo = [], hi = [];
    for (let i = 0; i < n; i++) {
      const w = 2 ** (1 + below(30));
      const a = below(Math.max(1, TOTAL - w));
      lo.push(a); hi.push(Math.min(TOTAL, a + 2 + below(w)));
    }
    const e = new RangeEncoder();
    for (let i = 0; i < n; i++) e.narrow(lo[i], hi[i]);
    const [data, pad] = e.finish();
    const d = new RangeDecoder(data, pad);
    for (let i = 0; i < n; i++) {
      const [w, p] = d.window();
      const b = bstar(w, p);
      assert.ok(lo[i] <= b && b < hi[i]);
      assert.ok(d.accept(lo[i], hi[i]));
      if (hi[i] + 2 <= TOTAL) assert.equal(d.accept(hi[i], hi[i] + 2), false);
    }
  }
});
