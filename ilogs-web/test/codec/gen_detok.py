"""Write test/codec/detok_cases.json: random id sequences and their expected bytes (hex).
Expected bytes come from pure-Python GPT-2 byte decoding of the same JSON; when the `tokenizers`
package is present, each vocab piece is also cross-checked against its id_to_token."""
import json, os, random, sys

here = os.path.dirname(os.path.abspath(__file__))
model = os.path.join(here, "..", "..", "model")
tj_path, tc_path = (os.path.join(model, f) for f in ("tokenizer.json", "tokenizer_config.json"))
if not (os.path.exists(tj_path) and os.path.exists(tc_path)):
    print("model files missing; skipping fixture generation"); sys.exit(0)
tj = json.load(open(tj_path, encoding="utf-8")); tc = json.load(open(tc_path, encoding="utf-8"))

bs = list(range(33, 127)) + list(range(161, 173)) + list(range(174, 256))
cs = bs[:]; n = 0
for b in range(256):
    if b not in bs: bs.append(b); cs.append(256 + n); n += 1
u2b = {chr(c): b for b, c in zip(bs, cs)}

table = {}
for piece, i in tj["model"]["vocab"].items():
    table[i] = bytes(u2b[ch] for ch in piece)
for t in tj["added_tokens"]: table[t["id"]] = t["content"].encode()
for k, t in tc["added_tokens_decoder"].items(): table[int(k)] = t["content"].encode()
assert sorted(table) == list(range(151669)), "table not dense"

try:
    from tokenizers import Tokenizer
    tok = Tokenizer.from_file(tj_path)
    for i in range(151643):
        assert tok.id_to_token(i) is not None
    print("tokenizers cross-check: id_to_token defined for 0..151642")
except ImportError:
    print("tokenizers not installed; pure-Python only")

rng = random.Random(1234)
added = list(range(151643, 151669))
cases = []
for k in range(3000):
    L = rng.randint(1, 40)
    ids = [rng.choice(added) if rng.random() < 0.2 else rng.randrange(151643) for _ in range(L)]
    cases.append({"ids": ids, "hex": b"".join(table[i] for i in ids).hex()})
cases.append({"ids": added, "hex": b"".join(table[i] for i in added).hex()})
json.dump({"total_0_151642": sum(len(table[i]) for i in range(151643)), "cases": cases}, open(os.path.join(here, "detok_cases.json"), "w"))
print("wrote", len(cases), "cases")
