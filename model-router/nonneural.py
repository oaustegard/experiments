#!/usr/bin/env python3
"""The hand-written, non-neural router: counts and lexicons over the prompt and the session so far,
word and character n-grams, and a logistic model per target. No embeddings, no network.

    python3 nonneural.py dev      # grouped 5-fold CV inside the training period
    python3 nonneural.py test     # fit on train, score the held-out period once -> out/nonneural_test.json
"""
import json, math, re, sys
import numpy as np
from scipy import sparse
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
from common import HERE, TIERS, EFFORTS, KINDS, load, is_test
from digest import ADVISOR

URL = re.compile(r"https?://\S+")
HEX8 = re.compile(r"\b[0-9a-f]{8}\b")
ISSUE = re.compile(r"(#\d+\b|/issues/\d+|/pull/\d+)")
PATH = re.compile(r"[\w./-]+\.(py|js|ts|md|json|html|sh|toml|yml|yaml|css|rs|go|mojo)\b")
# What the first words of a prompt ask for, in this user's vocabulary.
LEX = {
    "go": r"^(yes|yep|ok|okay|sure|do it|go|go ahead|proceed|continue|please do|sounds good|lgtm|ship it|merge|great|good|thanks|thank you|perfect|nice|cool)\b",
    "why": r"\b(why|how come|what happened|what went wrong|what's wrong|doesn'?t work|not working|broken|fails?|failing|failed|error|bug|crash|wrong|still)\b",
    "explore": r"\b(investigate|explore|audit|review|assess|evaluate|analy[sz]e|compare|figure out|find out|look into|dig into|research|survey|identify|diagnose|debug|understand)\b",
    "build": r"\b(build|implement|create|write|add|make|generate|port|convert|refactor|rewrite|design|develop|extend|train|fine-?tune|distill|quantize|optimi[sz]e)\b",
    "mech": r"\b(run|commit|push|publish|deploy|merge|rename|move|delete|remove|install|update|bump|fetch|download|list|show|print|open|close|post|announce|rebase|tag|release)\b",
    "experiment": r"\b(experiment|benchmark|measure|hypothesis|ablation|eval|evaluation|baseline|dataset|accuracy|ndcg|auroc|replicate|paper|arxiv|sota|novel|frontier)\b",
    "think": r"\b(think|thoughts?|opinion|idea|ideas|brainstorm|what do you think|should we|could we|would it|tradeoffs?|pros and cons|strategy|plan)\b",
    "resume": r"\b(resume|continue|pick up|carry on|where we left|keep going|next step|finish)\b",
    "all": r"\b(all|every|each|across|entire|whole|comprehensive|thorough|exhaustive|end[- ]to[- ]end|full)\b",
    "quick": r"\b(quick|quickly|just|simple|simply|small|tiny|minor|brief|briefly|short|one[- ]liner)\b",
}
LEX = {k: re.compile(v, re.I) for k, v in LEX.items()}


def prompt_of(t):
    if "_prompt" not in t:
        t["_prompt"] = ADVISOR.sub("", t["prompt"]).strip()[:20000]
    return t["_prompt"]


def dense(t):
    p = prompt_of(t)
    head = p[:400]
    words = p.split()
    f = {
        "len_log": math.log1p(len(p)), "words_log": math.log1p(len(words)), "lines_log": math.log1p(p.count("\n")),
        "short": float(len(words) <= 6), "tiny": float(len(words) <= 2), "long": float(len(p) > 1500),
        "pasted": float(len(p) > 4000), "q_end": float(p.rstrip().endswith("?")), "q_any": float("?" in p),
        "urls": min(3, len(URL.findall(p))), "only_url": float(bool(URL.fullmatch(p.strip()))),
        "hex8": float(bool(HEX8.search(p))), "issue": float(bool(ISSUE.search(p))), "paths": min(3, len(PATH.findall(p))),
        "code": float("```" in p or "\n    " in p), "bullets": min(5, len(re.findall(r"^\s*([-*]|\d+[.)])\s", p, re.M))),
        "first": float(t["idx"] == 0), "idx_log": math.log1p(t["idx"]), "mobile": float(t.get("entry") == "remote_mobile"),
        "desktop": float(t.get("entry") == "claude-desktop"),
        "hub": float((t.get("cwd") or "").endswith("claude-workspace")),
    }
    for k, rx in LEX.items():
        f["lex_" + k] = float(bool(rx.search(p)))
        f["lead_" + k] = float(bool(rx.search(head[:60])))
    # the session so far: what the previous turn turned out to be, and whether its reply ended on an offer
    h = t.get("hist")
    pf = ADVISOR.sub("", t.get("prev_final") or "").strip()
    f["prev_offer"] = float(pf.rstrip().endswith("?"))
    f["prev_tools_log"] = math.log1p(h["n_tools"]) if h else 0.0
    f["prev_out_log"] = math.log1p(h["out_tokens"]) if h else 0.0
    f["prev_errors"] = min(5, h["tool_errors"]) if h else 0.0
    f["prev_files"] = min(5, h["files"]) if h else 0.0
    f["prev_agents"] = min(3, h["agents"]) if h else 0.0
    f["prev_escalated"] = float(h["escalated"]) if h else 0.0
    f["go_after_offer"] = f["lead_go"] * f["prev_offer"]
    f["go_after_heavy"] = f["lead_go"] * f["prev_tools_log"]
    f["short_after_heavy"] = f["short"] * f["prev_tools_log"]
    return f


class Router:
    """One multinomial logistic model per target over [dense | word tf-idf | char tf-idf | context tf-idf]."""

    def __init__(self, C=1.0, wC=1.0):
        self.C, self.wC = C, wC

    def _text(self, t):
        return prompt_of(t)[:3000] + " " + prompt_of(t)[-500:]

    def _ctx(self, t):
        return (t.get("prev_prompt") or "")[:300] + " " + ADVISOR.sub("", t.get("prev_final") or "")[-300:]

    def _dense(self, turns):
        rows = []
        for t in turns:
            if "_dense" not in t:       # computed once per turn: the lexicon regexes are the slow part
                t["_dense"] = dense(t)
            rows.append([t["_dense"][k] for k in self.keys])
        return np.array(rows)

    def fit_features(self, turns):
        self.keys = sorted(dense(turns[0]))
        D = self._dense(turns)
        self.mu, self.sd = D.mean(0), D.std(0) + 1e-6
        self.word = TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=20000)
        self.char = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=3, sublinear_tf=True, max_features=30000)
        self.ctx = TfidfVectorizer(ngram_range=(1, 1), min_df=3, sublinear_tf=True, max_features=5000)
        self.word.fit([self._text(t) for t in turns]); self.char.fit([self._text(t) for t in turns])
        self.ctx.fit([self._ctx(t) for t in turns])
        return self

    def X(self, turns):
        D = (self._dense(turns) - self.mu) / self.sd
        return sparse.hstack([sparse.csr_matrix(D), self.wC * self.word.transform([self._text(t) for t in turns]),
                              self.wC * 0.7 * self.char.transform([self._text(t) for t in turns]),
                              self.wC * 0.5 * self.ctx.transform([self._ctx(t) for t in turns])]).tocsr()

    def fit(self, turns, targets):
        """targets: {name: (levels, [label per turn or None])}"""
        self.fit_features(turns)
        X = self.X(turns)
        self.models, self.levels = {}, {}
        for name, (levels, y) in targets.items():
            keep = [i for i, v in enumerate(y) if v is not None]
            m = LogisticRegression(C=self.C, max_iter=2000, class_weight=None)
            m.fit(X[keep], [levels.index(y[i]) for i in keep])
            self.models[name], self.levels[name] = m, levels
        return self

    def predict_proba(self, turns):
        X = self.X(turns)
        out = {}
        for name, m in self.models.items():
            P = np.zeros((len(turns), len(self.levels[name])))
            P[:, m.classes_] = m.predict_proba(X)
            out[name] = P
        return out


TARGETS = {"tier": TIERS, "effort": EFFORTS, "kind": KINDS, "trouble": [False, True]}


def labels(turns, who="opus"):
    return {name: (lv, [(t[who] or {}).get(name) if t.get(who) else None for t in turns]) for name, lv in TARGETS.items()}


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "dev"
    T = [t for t in load() if t.get("opus")]
    tr = [t for t in T if not is_test(t)]
    te = [t for t in T if is_test(t)]
    if mode == "dev":
        C = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
        wC = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
        groups = [t["sid"] for t in tr]
        P = {k: np.zeros((len(tr), len(v))) for k, v in TARGETS.items()}
        for a, b in GroupKFold(5).split(tr, groups=groups):
            r = Router(C, wC).fit([tr[i] for i in a], labels([tr[i] for i in a]))
            pr = r.predict_proba([tr[i] for i in b])
            for k in P:
                P[k][b] = pr[k]
        for k, lv in TARGETS.items():
            y = np.array([lv.index(t["opus"][k]) for t in tr])
            acc = (P[k].argmax(1) == y).mean()
            ll = -np.log(np.clip(P[k][np.arange(len(y)), y], 1e-9, 1)).mean()
            base = np.bincount(y).max() / len(y)
            print(f"{k:8s} acc {acc:.3f} (majority {base:.3f}) logloss {ll:.3f}  n {len(y)}")
    else:
        r = Router(float(sys.argv[2]) if len(sys.argv) > 2 else 1.0, float(sys.argv[3]) if len(sys.argv) > 3 else 1.0)
        r.fit(tr, labels(tr))
        pr = r.predict_proba(te)
        (HERE / "out").mkdir(exist_ok=True)
        json.dump({t["id"]: {k: pr[k][i].tolist() for k in pr} for i, t in enumerate(te)}, open(HERE / "out" / "nonneural_test.json", "w"))
        print("wrote", len(te))


if __name__ == "__main__":
    main()
