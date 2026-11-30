"""Shared loaders for wsp-fact-table: ARC, the released fact texts, gate outputs, paired bootstrap.

Everything resolves from this file's directory; nothing is absolute.
"""
from __future__ import annotations

import glob
import hashlib
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
RESULTS = ROOT / "results"
GATE = RESULTS / "gate"
ARC_SNAPSHOT = DATA / "hf" / "hub" / "datasets--allenai--ai2_arc" / "snapshots" / "*"
TEXT_DIR = DATA / "wsp" / "text"
SUBSETS = ("ARC-Easy", "ARC-Challenge")

# The eight Claude Opus 5.5 table-model runs whose text the paper released under bm25/text/.
# `model` is the folder under models/ in the paper's repo when that replicate's built model was
# released too, which is what makes a question-by-question pairing possible. The other four have
# only the aggregate accuracy stored in bm25/results.json.
RUNS = {
    "free-arc_blind_K0_r0": {"family": "LLM-designed", "gen": 1, "model": "opus/free-arc_blind_K0_r0"},
    "free-arc_blind_K0_r1": {"family": "LLM-designed", "gen": 1, "model": None},
    "free5-arc_blind_K0_r0": {"family": "LLM-designed", "gen": 5, "model": None},
    "free5-arc_blind_K0_r1": {"family": "LLM-designed", "gen": 5, "model": "opus/free5-arc_blind_K0_r1"},
    "mem_assoc2-arc_blind_K0_r0": {"family": "associative-memory", "gen": 1, "model": "opus/mem_assoc2-arc_blind_K0_r0"},
    "mem_assoc2-arc_blind_K0_r1": {"family": "associative-memory", "gen": 1, "model": None},
    "mem_assoc2_g5-arc_blind_K0_r0": {"family": "associative-memory", "gen": 5, "model": "opus/mem_assoc2_g5-arc_blind_K0_r0"},
    "mem_assoc2_g5-arc_blind_K0_r1": {"family": "associative-memory", "gen": 5, "model": None},
}
PAIRED_RUNS = [r for r, v in RUNS.items() if v["model"]]
HEADLINE_RUN = "free5-arc_blind_K0_r1"  # the 54.4% model


def load_arc(split: str):
    """(questions, options, answers, subset) in the paper repo's order: Easy then Challenge,
    four-option questions only (wsp/arc.py). The gate logits are in this order."""
    import pandas as pd

    parts = []
    for s in SUBSETS:
        df = pd.read_parquet(glob.glob(str(ARC_SNAPSHOT / s / f"{split}-*.parquet"))[0])
        df["subset"] = s
        parts.append(df)
    df = pd.concat(parts, ignore_index=True)
    df = df[df["choices"].map(lambda c: len(c["text"]) == 4)].reset_index(drop=True)
    answers = np.array([list(c["label"]).index(k) for c, k in zip(df["choices"], df["answerKey"])], dtype=np.int64)
    return (df["question"].tolist(), [list(c["text"]) for c in df["choices"]], answers, df["subset"].to_numpy())


def fact_lines(run: str) -> list[str]:
    """One document per line, exactly as the paper's BM25 baseline reads the file."""
    return (TEXT_DIR / f"{run}.txt").read_text(encoding="utf-8").splitlines()


def query_text(question: str, option: str) -> str:
    """The retrieval query for one option: the question plus that option (Clark et al. 2018)."""
    return f"{question.strip()} {option.strip()}"


def sha(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()


def credit(logits: np.ndarray, answers: np.ndarray) -> np.ndarray:
    """Per-question credit under the paper repo's rule (wsp/free_model.accuracy): 1 for a right
    answer, 0 for a wrong one, 1/n_options when every option scores the same (unanswered)."""
    logits = np.asarray(logits, dtype=np.float64)
    answered = logits.max(1) > logits.min(1)
    right = (logits.argmax(1) == answers) & answered
    return np.where(answered, right.astype(np.float64), 1.0 / logits.shape[1])


def paired_bootstrap(a: np.ndarray, b: np.ndarray, n_boot: int = 10000, seed: int = 0) -> dict:
    """Mean of a - b over questions with a 95% percentile interval from resampling questions."""
    d = np.asarray(a, dtype=np.float64) - np.asarray(b, dtype=np.float64)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(d), size=(n_boot, len(d)))
    means = d[idx].mean(1)
    lo, hi = np.percentile(means, [2.5, 97.5])
    return {"diff": float(d.mean()), "lo": float(lo), "hi": float(hi), "n": int(len(d)),
            "p_two_sided": float(2 * min((means <= 0).mean(), (means >= 0).mean()))}


def gate_logits(run: str, split: str = "test") -> np.ndarray | None:
    """Logits of the released table model for `run`, rebuilt by gate_table.py; None when the
    paper did not release that replicate's model."""
    model = RUNS[run]["model"]
    if model is None:
        return None
    return np.load(GATE / f"{model.replace('/', '__')}.npz", allow_pickle=False)[split]


def repo_bm25_logits(run: str, split: str = "test", stem: bool = True) -> np.ndarray:
    """Logits of the paper repo's own BM25 solver over `run`'s text, from gate_bm25.py."""
    z = np.load(GATE / f"bm25__{run}.npz", allow_pickle=False)
    return z[f"{split}_{'stem' if stem else 'plain'}"]


def save_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, indent=1))
    tmp.replace(path)
