"""test/tok_cases.json: Python ids for the strings test/tok_check.mjs runs through web/tokenizer.js. Every MSD query
as the engine is fed it (alias-rewritten, with the biomedical instruction), 300 calibration queries, and edge cases;
each also confirms that encode("[Q] " + s) == [Q] + encode(s), the identity the JS side relies on."""
import json, pickle, sys
from pathlib import Path
import numpy as np
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "run"))
import late, quant  # noqa: E402

_, qs, qtext, _, _ = quant.msd()
texts = qtext["id"] + qtext["desc"]
import pyarrow.parquet as pq  # noqa: E402
pool = [t for t in pq.read_table(quant.TEXTS, columns=["text"]).column("text").to_pylist() if t.startswith("Instruct: ")]
texts += [pool[i] for i in np.random.default_rng(1).choice(len(pool), 300, replace=False)]
texts += ["", " ", "DON'T IT'S we'LL", "naïve café — 5–10 mg/kg ≥ 3×", "CYP2C19*2 rs4244285 p.Arg144Cys", "日本語のテキスト",
          "tabs\tand\nnewlines\r\n  end  ", "😀 emoji 🧬", "[Q] inside text", "<|im_end|> special", "α-synuclein β2-microglobulin"]
tok = late.tokenizer()
cases = []
for t in texts:
    q = late.query_ids(tok, t)
    assert q[0] == late.Q_TOKEN and q[1:] == tok.encode(t, add_special_tokens=False).ids or t == "[Q] inside text", t
    cases.append({"text": t, "ids": q})
(ROOT / "test" / "tok_cases.json").write_text(json.dumps({"q_token": late.Q_TOKEN, "cases": cases}))
print(len(cases), "cases")
