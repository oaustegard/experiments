"""Write out/vocab.json: one entry per token id of the Unlimited-SVG tokenizer.

Each entry is the token's byte-level string (GPT-2 bytes_to_unicode characters, as stored in
tokenizer.json's model.vocab), or null when the decoder must skip the id:

- special added tokens (added_tokens with "special": true) -> null
- ids with no entry in model.vocab or added_tokens (up to 129,280) -> null

Non-special added tokens are ordinary text to HF's decode(skip_special_tokens=True), which emits
their raw content. They are stored as the byte-level form of that content, so the same byte
decoder handles them. For these, added_tokens content overrides model.vocab, because some
model.vocab entries are raw text that the byte table cannot invert.
"""
import json
import sys
from pathlib import Path

SRC = Path("/home/user/models/usvg/tokenizer.json")
OUT = Path(__file__).resolve().parent.parent / "out" / "vocab.json"
VOCAB_SIZE = 129280


def bytes_to_unicode():
    """GPT-2's bytes_to_unicode: byte value -> printable character."""
    bs = list(range(ord("!"), ord("~") + 1)) + list(range(ord("¡"), ord("¬") + 1)) + list(range(ord("®"), ord("ÿ") + 1))
    cs = bs[:]
    n = 0
    for b in range(256):
        if b not in bs:
            bs.append(b)
            cs.append(256 + n)
            n += 1
    return {b: chr(c) for b, c in zip(bs, cs)}


B2U = bytes_to_unicode()


def to_byte_level(text):
    return "".join(B2U[b] for b in text.encode("utf-8"))


def main():
    tok = json.loads(SRC.read_text(encoding="utf-8"))
    model_vocab = tok["model"]["vocab"]
    added = tok["added_tokens"]

    out = [None] * VOCAB_SIZE
    for s, i in model_vocab.items():
        if not 0 <= i < VOCAB_SIZE:
            sys.exit(f"model.vocab id {i} out of range")
        out[i] = s

    special_ids = set()
    raw_in_model_vocab = 0
    for a in added:
        i = a["id"]
        if not 0 <= i < VOCAB_SIZE:
            sys.exit(f"added token id {i} out of range")
        if a["special"]:
            special_ids.add(i)
            out[i] = None
            continue
        # model.vocab holds some non-special added tokens as raw text (literal spaces, not byte-level),
        # which the byte table cannot invert. The added_tokens content is the authority.
        expect = to_byte_level(a["content"])
        if out[i] != expect:
            raw_in_model_vocab += 1
        out[i] = expect
    print(f"non-special added tokens whose model.vocab entry was raw text, now byte-level: {raw_in_model_vocab}")

    normal = sum(1 for i in range(VOCAB_SIZE) if out[i] is not None)
    special = len(special_ids)
    missing = sum(1 for i in range(VOCAB_SIZE) if out[i] is None and i not in special_ids)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(f"normal {normal}  special {special}  missing {missing}  total {VOCAB_SIZE}")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
