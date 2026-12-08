"""Write out/detok_fixture.json: 200 (ids, text) cases for check_detok.mjs.

text is tokenizer.decode(ids, skip_special_tokens=True) from transformers AutoTokenizer on the
Unlimited-SVG snapshot. Cases:
  100 random sequences of 1-200 ids drawn from normal ids (not special),
   60 encodings of SVG-like strings,
   40 random sequences of normal ids with 1-5 special ids mixed in.

Also reports, per case, whether HF's text equals a plain byte decode (inverse of the byte-level table
on out/vocab.json, nulls skipped, UTF-8 with replacement). Differences are printed, not hidden.
"""
import json
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "run"))
from vocab import B2U  # noqa: E402  (byte -> char table, same as run/vocab.py)

MODEL = "/home/user/models/usvg"
OUT = ROOT / "out" / "detok_fixture.json"
SEED = 20261208


def svg_strings(rng, n):
    num = lambda lo, hi: str(rng.randint(lo, hi))  # noqa: E731
    fl = lambda: f"{rng.uniform(-50, 50):.2f}"  # noqa: E731
    templates = [
        lambda: f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {num(16, 2048)} {num(16, 2048)}">',
        lambda: f'<path d="M{fl()} {fl()} C{fl()} {fl()} {fl()} {fl()} {fl()} {fl()} Z" fill="#{rng.randrange(1 << 24):06x}"/>',
        lambda: f'<rect x="{num(0, 99)}" y="{num(0, 99)}" width="{num(1, 300)}" height="{num(1, 300)}" rx="{num(0, 12)}"/>',
        lambda: f'<circle cx="{fl()}" cy="{fl()}" r="{num(1, 40)}" stroke-width="0.5"/>',
        lambda: f'<text x="{num(0, 500)}" y="{num(0, 500)}" font-size="{num(8, 72)}">Größe 日本 🙂</text>',
        lambda: f'<text x="{num(0, 500)}" y="{num(0, 500)}">Hello, wörld — {num(1, 99)} items</text>',
        lambda: f'<g transform="translate({fl()},{fl()}) scale(1.25)">',
        lambda: "</g>",
        lambda: f'<line x1="{fl()}" y1="{fl()}" x2="{fl()}" y2="{fl()}" stroke="black"/>',
        lambda: f'<polyline points="{fl()},{fl()} {fl()},{fl()} {fl()},{fl()}"/>',
        lambda: f"<title>Icon  {num(1, 9)}\n  caption</title>",
    ]
    return ["".join(rng.choice(templates)() for _ in range(rng.randint(1, 4))) for _ in range(n)]


def main():
    from transformers import AutoTokenizer

    tok = AutoTokenizer.from_pretrained(MODEL, trust_remote_code=True)
    special = {i for i, a in tok.added_tokens_decoder.items() if a.special}
    special |= set(tok.all_special_ids)
    normal = sorted(set(tok.get_vocab().values()) - special)
    special = sorted(special)
    rng = random.Random(SEED)

    cases = []
    for _ in range(100):
        n = rng.randint(1, 200)
        cases.append(("random", [rng.choice(normal) for _ in range(n)]))
    for s in svg_strings(rng, 60):
        cases.append(("svg", tok.encode(s, add_special_tokens=False)))
    for _ in range(40):
        ids = [rng.choice(normal) for _ in range(rng.randint(1, 200))]
        for _ in range(rng.randint(1, 5)):
            ids.insert(rng.randrange(len(ids) + 1), rng.choice(special))
        cases.append(("special", ids))
    assert len(cases) == 200

    # plain byte decode, independent of HF's decoder
    inv = {c: b for b, c in B2U.items()}
    vocab = json.loads((ROOT / "out" / "vocab.json").read_text(encoding="utf-8"))

    def plain(ids):
        buf = bytearray()
        for i in ids:
            s = vocab[i]
            if s is None:
                continue
            buf.extend(inv[ch] for ch in s)
        return buf.decode("utf-8", errors="replace")

    records = []
    differs = []
    for k, (kind, ids) in enumerate(cases):
        text = tok.decode(ids, skip_special_tokens=True)
        if text != plain(ids):
            differs.append(k)
        records.append({"kind": kind, "ids": ids, "text": text})

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"tokenizer": MODEL, "seed": SEED, "cases": records}, ensure_ascii=False), encoding="utf-8")
    kinds = {k: sum(1 for c in records if c["kind"] == k) for k in ("random", "svg", "special")}
    print(f"cases {len(records)}  kinds {kinds}  normal ids {len(normal)}  special ids {len(special)}")
    print(f"HF decode differs from plain byte decode on {len(differs)} cases: {differs[:20]}")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
