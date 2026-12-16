// lnum2 zip side (web/codec/xformsenc.js). Oracles: the vectors of ref/gen_xforms.py (reference _lnum2_extract: coded texts
// and payload), and the side blobs of goldens G2 and G7, which hold lnum2 beside other kinds.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { parseSide, restoreFields, XFORM_KINDS } from "../../web/codec/fields.js";
import { extractFields, REFERENCE_KINDS } from "../../web/codec/fieldsenc.js";
import { restoreXform } from "../../web/codec/xforms.js";
import { lnum2Hook } from "../../web/codec/xformsenc.js";
import { headerOf } from "./golden.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const hex = (u) => Buffer.from(u).toString("hex");
const strip = (ps) => ps.map(({ kind, ph, raw }) => ({ kind, ph, raw: hex(raw) }));

for (const file of ["xforms_lnum2.json", "xforms_lnum2_edge.json"]) {
  const v = JSON.parse(fs.readFileSync(here(`./vectors/${file}`), "utf8"));
  test(`${file}: vectors present`, () => assert.ok(v.cases.length >= 8));
  for (const c of v.cases) {
    test(`${file}/${c.name}: hook equals the reference`, () => {
      const input = c.texts.slice();
      const r = lnum2Hook(input);
      assert.deepEqual(input, c.texts, "input not modified");
      if (c.pay === null) {
        assert.equal(r, null);
        assert.deepEqual(c.coded, c.texts);
        return;
      }
      assert.ok(r, "the transform must find the runs");
      assert.deepEqual(r.texts, c.coded);
      assert.equal(hex(r.pay), c.pay);
      assert.deepEqual(restoreXform("lnum2", r.texts, r.pay), c.texts);
    });
  }
}

test("lnum2 on no texts", () => assert.equal(lnum2Hook([]), null));

// ncol and b64 are units F3 and F4. Until they exist their hooks are replays of the golden: each one checks that it is
// handed the texts the reference gave it (found by restoring the golden's detok backwards) and returns the golden's
// output and payload. lnum2 runs first, on the texts of the fields before it, so its own output is checked for real.
for (const g of ["G2", "G7"]) {
  test(`${g}: extractFields with the lnum2 hook gives detok and the archive's side blob`, () => {
    const dir = here(`../golden-arch/${g}/`);
    const meta = JSON.parse(fs.readFileSync(`${dir}meta.json`, "utf8"));
    const gb = fs.readFileSync(`${dir}archive.gb`);
    const side = headerOf(meta, gb).fside;
    const want = parseSide(side);
    const names = want.map((p) => p.kind);
    assert.ok(names.includes("lnum2"), "the golden holds lnum2");
    if (g === "G2") assert.equal(new Set(names).size, 5, "five field kinds in G2");
    const orig = meta.stages.fields_restored[0];
    const detok = meta.stages.detok[0];
    const xs = want.filter((p) => p.x);
    // states: X[k] = texts after the first k xform kinds applied in order (b64 last)
    const order = [...xs.filter((p) => p.kind !== "b64"), ...xs.filter((p) => p.kind === "b64")];
    const states = [detok];
    for (let k = order.length - 1; k >= 0; k--) states.unshift(restoreXform(order[k].kind, states[0], order[k].raw));
    const replay = (kind) => {
      const k = order.findIndex((p) => p.kind === kind);
      return (t) => {
        assert.deepEqual(t, states[k], `${kind} input`);
        return { texts: states[k + 1], pay: order[k].raw };
      };
    };
    const hooks = { lnum2: lnum2Hook };
    for (const k of ["ncol", "b64"]) if (names.includes(k)) hooks[k] = replay(k);
    const kinds = REFERENCE_KINDS.filter((k) => !XFORM_KINDS.includes(k) || names.includes(k)); // auto, lnum2, [ncol], dec10, [b64]
    const r = extractFields(orig, { kinds, hooks });
    assert.equal(r.text.length, detok.length);
    r.text.forEach((t, i) => assert.ok(t === detok[i], `detok ${i} differs`));
    assert.deepEqual(strip(r.kinds), strip(want));
    assert.equal(hex(r.side), hex(side), "side blob byte for byte");
    assert.deepEqual(restoreFields(r.text, r.side, { restoreXform }), orig);
    // lnum2 alone, on the texts it saw in the reference
    const l = order.findIndex((p) => p.kind === "lnum2");
    const one = lnum2Hook(states[l]);
    assert.deepEqual(one.texts, states[l + 1]);
    assert.equal(hex(one.pay), hex(order[l].raw));
  });
}
