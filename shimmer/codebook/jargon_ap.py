"""Experiment 3 metric: mean literal AP of one-word jargon queries over the site chunks, per model.

Query = a mined jargon word (the 40 with the highest document frequency). Relevant = every chunk whose raw text (title +
heading + body, before alias rewriting) contains the word as a whole word. AP is over the full ranking of chunks scoring > 0
(ties: chunk order). Per-query APs are saved for paired CIs. Also: alias queries (surface form -> chunks holding the target).
"""
import json
import re
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_codebook as bc  # noqa: E402
import eval_grid as eg  # noqa: E402
import gzip  # noqa: E402

J = json.load(open(HERE / "jargon.json"))
rows = [json.loads(l) for l in gzip.open(eg.SITE_CORPUS, "rt")]
texts = [r["title"] + ". " + (r["heading"] + ". " if r.get("heading") else "") + r["text"] for r in rows]
low = [t.lower() for t in texts]
TERMS = [w for w in J["words"] if w in J["df"]][:40]
ALIAS_Q = [(s, t) for s, t in J["aliases"] if re.fullmatch(r"[a-z ]+", s) and sum(bool(re.search(r"\b" + t + r"\b", x)) for x in low) >= 5][:15]


def rel_mask(word):
    pat = re.compile(r"(?<![a-z0-9])" + re.escape(word) + r"(?![a-z0-9])")
    return np.array([bool(pat.search(x)) for x in low])


def ap(scores, rel):
    o = np.argsort(-scores, kind="stable")
    o = o[scores[o] > 0]
    hits = rel[o]
    if rel.sum() == 0:
        return np.nan
    cum = np.cumsum(hits)
    return float((cum[hits] / (np.flatnonzero(hits) + 1)).sum() / rel.sum())


def score(model_args, name):
    class A: pass
    a = A(); a.model = None; a.neighbours, a.min_cos, a.hygiene, a.jargon = model_args
    enc = eg.Enc(*eg.load_model(a))
    D = enc.docs(texts)
    Q = enc.queries(TERMS)
    S = (Q @ D.T).toarray()
    lit = np.array([ap(S[i], REL[w]) for i, w in enumerate(TERMS)])
    Q2 = enc.queries([s for s, _ in ALIAS_Q])
    S2 = (Q2 @ D.T).toarray()
    al = np.array([ap(S2[i], REL[t]) for i, (s, t) in enumerate(ALIAS_Q)])
    return lit, al


REL = {w: rel_mask(w) for w in TERMS + [t for _, t in ALIAS_Q]}
CFG = {"stock": (15, 0.4, False, None), "j_s_both": (15, 0.4, False, "jargon.json"), "j_s_rows": (15, 0.4, False, "jargon_rows_only.json"),
       "j_s_alias": (15, 0.4, False, "jargon_alias_only.json"), "win": (15, 0.2, True, None), "j_w_both": (15, 0.2, True, "jargon.json"),
       "j_w_rows": (15, 0.2, True, "jargon_rows_only.json"), "j_w_alias": (15, 0.2, True, "jargon_alias_only.json")}
if __name__ == "__main__":
    out, per = {}, {}
    for n, c in CFG.items():
        lit, al = score(c, n)
        per[n] = (lit, al)
        out[n] = {"literal_AP": round(float(np.nanmean(lit)), 4), "alias_target_AP": round(float(np.nanmean(al)), 4)}
        print(n, out[n], flush=True)
    rng = np.random.default_rng(0)
    for n, ref in (("j_s_both", "stock"), ("j_s_rows", "stock"), ("j_s_alias", "stock"), ("j_w_both", "win"), ("j_w_rows", "win"), ("j_w_alias", "win")):
        for k, i in (("literal_AP", 0), ("alias_target_AP", 1)):
            d = per[n][i] - per[ref][i]
            idx = rng.integers(0, len(d), (2000, len(d)))
            out[n][f"{k}_delta_vs_{ref}"] = [round(float(d.mean()), 4), round(float(np.percentile(d[idx].mean(1), 2.5)), 4), round(float(np.percentile(d[idx].mean(1), 97.5)), 4)]
    out["terms"] = TERMS
    out["alias_queries"] = ALIAS_Q
    json.dump(out, open(HERE / "results" / "jargon_ap.json", "w"), indent=1)
