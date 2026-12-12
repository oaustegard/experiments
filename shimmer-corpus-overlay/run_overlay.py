"""Score each overlay against stock Shimmer. Settings are picked on dev queries; test queries are scored once.

    python3 run_overlay.py <msd|scifact|nfcorpus> [source ...]

Writes results/<set>.json and results/perq/<set>.npz (per-query test scores for every arm).
Arms: each source alone, the group sources with the term rows added, and the best groups with the best links.
"""
import hashlib
import json
import sys
import time

import numpy as np
from lib import (
    OVERLAYS,
    RESULTS,
    Matcher,
    build_model,
    delta,
    key,
    load_overlay,
    load_set,
    load_shimmer,
    per_query,
    r4,
    score,
)

GROUPS = ("abbrev1", "abbrev2", "agent", "hand")
LINKS = ("cooc1", "cooc2", "blink", "ettin")
MODES = (("append", False), ("replace", True))
G = (0.5, 1.0, 2.0, 4.0, 8.0)
KEEP = (0.25, 0.5, 1.0)
W = (0.1, 0.25, 0.5, 1.0)


def merge(groups, terms):
    """Group concepts first, then every term concept no group already holds; the terms' edges are renumbered."""
    concepts = [list(c) for c in groups["concepts"]]
    owner = {key(s): i for i, c in enumerate(concepts) for s in c}
    idx = []
    for c in terms["concepts"]:
        k = key(c[0])
        if k not in owner:
            owner[k] = len(concepts); concepts.append(list(c))
        idx.append(owner[k])
    edges = [[idx[a] if isinstance(a, int) else a, idx[b] if isinstance(b, int) else b, w] for a, b, w in terms.get("edges", [])]
    return {"concepts": concepts, "edges": edges}


def keep_edges(overlay, frac):
    e = sorted(overlay["edges"], key=lambda x: -x[2])[: int(len(overlay["edges"]) * frac)]
    top = e[0][2] if e else 1.0
    return {"concepts": overlay["concepts"], "edges": [[a, b, w / top] for a, b, w in e]}


class Bench:
    def __init__(self, name):
        self.ds = load_set(name); self.stock = load_shimmer(); self.vocab = self.stock.tokenizer.get_vocab(); self.cache = {}
        self.base = {sp: per_query(self.ds, sp, score(self.stock, self.ds["docs"], self.ds[sp]["queries"])) for sp in ("dev", "test")}

    def texts(self, overlay, replace):
        """The corpus and both query sets with concept tokens written in; cached per concept list and mode."""
        h = hashlib.sha1(json.dumps([overlay["concepts"], replace]).encode()).hexdigest()
        if h not in self.cache:
            m = Matcher(overlay["concepts"], self.vocab); names = [f"zq{k:05d}x" for k in range(len(overlay["concepts"]))]
            rw = lambda xs: [m.rewrite(x, names, replace) for x in xs]
            docs = rw(self.ds["docs"]); q = {sp: rw(self.ds[sp]["queries"]) for sp in ("dev", "test")}
            touched = {"docs": r4(np.mean([a != b for a, b in zip(docs, self.ds["docs"])])),
                       "test_queries": r4(np.mean([a != b for a, b in zip(q["test"], self.ds["test"]["queries"])]))}
            self.cache = {h: (docs, q, touched)}
        return self.cache[h]

    def run(self, overlay, replace, g, w, split):
        docs, q, _ = self.texts(overlay, replace)
        model, _ = build_model(self.stock, overlay, g, w)
        return per_query(self.ds, split, score(model, docs, q[split]))

    def arm(self, overlay, grid):
        """Pick (mode, g, keep, w) on dev, then score test once. grid is a list of (mode name, replace, g, keep, w)."""
        best = None
        for mode, replace, g, keep, w in grid:
            ov = keep_edges(overlay, keep) if overlay.get("edges") else overlay
            dev = self.run(ov, replace, g, w, "dev").mean()
            if best is None or dev > best[0] + 1e-9:
                best = (dev, mode, replace, g, keep, w, ov)
        dev, mode, replace, g, keep, w, ov = best
        test = self.run(ov, replace, g, w, "test")
        out = {"concepts": len(ov["concepts"]), "edges": len(ov.get("edges", [])), "mode": mode, "g": g, "keep": keep, "w": w,
               "dev": r4(dev), "dev_stock": r4(self.base["dev"].mean()), "test": r4(test.mean()),
               "vs_stock": delta(test, self.base["test"]), "touched": self.texts(ov, replace)[2]}
        if "form" in self.ds["test"]:
            f = np.array(self.ds["test"]["form"])
            out["by_form"] = {x: r4(test[f == x].mean()) for x in ("catalog", "symbol", "mesh")}
        return out, test, (mode, replace, g)


def main(name, only):
    t0 = time.time(); B = Bench(name); have = lambda s: (OVERLAYS / name / f"{s}.json").exists()
    out = {"set": name, "metric": B.ds["metric"], "n_docs": len(B.ds["docs"]), "n_test": len(B.base["test"]), "n_dev": len(B.base["dev"]),
           "arms": {"stock": {"test": r4(B.base["test"].mean()), "dev": r4(B.base["dev"].mean())}}}
    if "form" in B.ds["test"]:
        f = np.array(B.ds["test"]["form"]); out["arms"]["stock"]["by_form"] = {x: r4(B.base["test"][f == x].mean()) for x in ("catalog", "symbol", "mesh")}
    perq = {"stock": B.base["test"]}
    plain = [(m, r, g, 1.0, 1.0) for m, r in MODES for g in G]
    terms = load_overlay(name, "terms")

    def do(label, overlay, grid):
        if only and label.split("+")[0] not in only and label not in only:
            return None
        res, test, cfg = B.arm(overlay, grid)
        if "terms" in perq and label != "terms":
            res["vs_terms"] = delta(test, perq["terms"])
        out["arms"][label] = res; perq[label] = test
        print(f"{label:22s} dev {res['dev']:.4f} test {res['test']:.4f} {res['vs_stock']} vs terms {res.get('vs_terms', {}).get('d')} {res['mode']} g={res['g']} keep={res['keep']} w={res['w']} "
              f"[{time.time() - t0:.0f}s]", flush=True)
        return cfg

    tcfg = do("terms", terms, plain) or ("append", False, 1.0)
    best_group = None
    for s in GROUPS:
        if have(s):
            do(s, load_overlay(name, s), plain)
            do(s + "+terms", merge(load_overlay(name, s), terms), plain)
            d = out["arms"].get(s + "+terms", {}).get("dev")
            if d is not None and (best_group is None or d > best_group[0]):
                best_group = (d, s)
    best_link = None
    for s in LINKS:
        if have(s):
            do(s, load_overlay(name, s), [(tcfg[0], tcfg[1], tcfg[2], k, w) for k in KEEP for w in W])
            d = out["arms"].get(s, {}).get("dev")
            if d is not None and (best_link is None or d > best_link[0]):
                best_link = (d, s)
    if best_group and best_link:
        gs, ls = best_group[1], best_link[1]; a = out["arms"][gs + "+terms"]; b = out["arms"][ls]
        do(f"{gs}+{ls}", merge(load_overlay(name, gs), load_overlay(name, ls)),
           [(a["mode"], a["mode"] == "replace", a["g"], b["keep"], b["w"])])
    out["seconds"] = round(time.time() - t0, 1)
    p = RESULTS / f"{name}.json"; RESULTS.mkdir(exist_ok=True)
    if only and p.exists():
        old = json.loads(p.read_text()); old["arms"].update(out["arms"]); out = old
        prev = dict(np.load(RESULTS / "perq" / f"{name}.npz")); prev.update(perq); perq = prev
    p.write_text(json.dumps(out, indent=1)); (RESULTS / "perq").mkdir(exist_ok=True)
    np.savez_compressed(RESULTS / "perq" / f"{name}.npz", **perq)


if __name__ == "__main__":
    main(sys.argv[1], set(sys.argv[2:]))
