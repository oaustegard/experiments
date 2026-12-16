import test from "node:test";
import assert from "node:assert/strict";
import { Drafter, orderLadder } from "../../web/codec/draft.js";

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

// Brute force over the drafter's order ladder: longest ladder order with an earlier occurrence (ending e <= L-1), newest e wins.
function brute(h, L, maxOrder, D) {
  for (const k of orderLadder(maxOrder).slice().reverse()) {
    if (k > L) continue;
    for (let e = L - 1; e >= k; e--) {
      let ok = true;
      for (let x = 1; x <= k; x++) if (h[e - x] !== h[L - x]) { ok = false; break; }
      if (ok) return h.slice(e, Math.min(e + D, L));
    }
  }
  return [];
}

function check(seq, maxOrder, D, every = 1) {
  const d = new Drafter({ maxOrder, D });
  for (let i = 0; i < seq.length; i++) {
    d.push([seq[i]]);
    if (i % every) continue;
    const got = Array.from(d.propose());
    const want = Array.from(brute(seq, i + 1, maxOrder, D));
    assert.deepEqual(got, want, `at length ${i + 1}`);
  }
}

test("random sequences match brute force", () => {
  for (const [V, n, mo, D] of [[2, 400, 8, 3], [4, 400, 32, 3], [50, 400, 5, 2], [1000, 300, 32, 4]]) {
    const r = rng(V * 7 + n);
    check(Array.from({ length: n }, () => Math.floor(r() * V)), mo, D);
  }
});

test("repetitive sequences match brute force", () => {
  const r = rng(5);
  const unit = Array.from({ length: 11 }, () => Math.floor(r() * 6));
  const seq = [];
  for (let i = 0; i < 40; i++) { seq.push(...unit); if (r() < 0.3) seq.push(Math.floor(r() * 6)); }
  check(seq, 32, 3);
  check(new Array(200).fill(7), 32, 3);
  check(seq, 4, 5);
});

test("empty when no match; newest occurrence wins", () => {
  const d = new Drafter({ maxOrder: 4, D: 2 });
  assert.equal(d.propose().length, 0);
  d.push([1, 2, 3]);
  assert.equal(d.propose().length, 0);
  d.push([9, 1, 2, 5, 1, 2]);
  assert.deepEqual(Array.from(d.propose()), [5, 1]);
  assert.deepEqual(Array.from(d.propose(1)), [5]);
});

test("push accepts iterables", () => {
  const d = new Drafter();
  d.push(new Set([1, 2, 3]).values());
  d.push(new Int32Array([1, 2]));
  assert.deepEqual(Array.from(d.propose()), [3, 1, 2]);
});

test("log-like sequence has high acceptance", () => {
  const r = rng(11);
  const tpl = Array.from({ length: 24 }, (_, i) => 100 + i);
  const seq = [];
  for (let line = 0; line < 400; line++) {
    for (let i = 0; i < tpl.length; i++) seq.push(i % 6 === 3 ? 1000 + Math.floor(r() * 10) : tpl[i]);
  }
  const d = new Drafter({ D: 3 });
  let prop = 0, acc = 0;
  for (let i = 0; i < seq.length; i++) {
    const p = d.propose();
    for (let j = 0; j < p.length; j++) { prop++; if (i + j < seq.length && p[j] === seq[i + j]) acc++; else break; }
    d.push([seq[i]]);
  }
  const rate = acc / (seq.length);
  console.log(`acceptance: ${acc} accepted drafted tokens over ${seq.length} tokens (${(rate * 100).toFixed(1)}%), proposed ${prop}`);
  assert.ok(rate > 0.5, `rate ${rate}`);
});

test("reset clears history", () => {
  const d = new Drafter();
  d.push([1, 2, 3, 1, 2]);
  assert.deepEqual(Array.from(d.propose()), [3, 1, 2]);
  d.reset();
  assert.equal(d.propose().length, 0);
  d.push([1, 2]);
  assert.equal(d.propose().length, 0);
});

test("push cost per token", () => {
  const r = rng(3);
  const n = 300000;
  const seq = new Int32Array(n);
  for (let i = 0; i < n; i++) seq[i] = r() < 0.7 && i > 50 ? seq[i - 40] : Math.floor(r() * 5000);
  for (let rep = 0; rep < 2; rep++) {
    const d = new Drafter();
    const t0 = process.hrtime.bigint();
    d.push(seq);
    const t1 = process.hrtime.bigint();
    for (let i = 0; i < 20000; i++) d.propose();
    const t2 = process.hrtime.bigint();
    if (rep) console.log(`push: ${Number(t1 - t0) / n} ns/token; propose: ${Number(t2 - t1) / 20000} ns`);
    if (rep) assert.ok(Number(t1 - t0) / n < 20000);   // about 1 us unloaded; the bound only catches a blowup (the suite runs beside GPU jobs)
  }
});
