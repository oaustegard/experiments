"""update.py membership logic, with the store and the embedder replaced by fakes.

    python3 -m pytest -q codex/test_update.py
"""

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update


def row(i, live=True, by=None, tags=(), head="note"):
    return {"id": i, "created_at": "2026-12-01", "deleted_at": None if live or by else "2026-12-02",
            "is_superseded": "1" if by else "0", "superseded_by": by, "tags": json.dumps(list(tags)), "head": head}


def test_resolve_follows_chain_and_stops_dead():
    st = {"a": row("a", by="b"), "b": row("b", by="c"), "c": row("c"), "d": row("d", live=False)}
    assert update.resolve("a", st) == "c"
    assert update.resolve("d", st) is None
    assert update.resolve("missing", st) is None


def test_eligible_skips_pages_and_excluded_tags():
    assert update.eligible(row("a"))
    assert not update.eligible(row("a", head="CODEX PAGE: x"))
    assert not update.eligible(row("a", tags=["health"]))
    assert not update.eligible(row("a", live=False))


def test_plan_moves_successors_and_assigns_orphans(tmp_path, monkeypatch):
    hub = tmp_path / "hub"
    (hub / "codex" / "state").mkdir(parents=True)
    # two topics; centroids on the x and y axes
    state = {"weak_fit": 0.5, "runs": [], "topics": {
        "t1": {"title": "X things", "section": "Skills and tooling", "ids": ["old", "keep"], "sessions": [],
               "centroid": [1.0, 0.0], "related": [], "dirty_since": None, "pending": 0},
        "t2": {"title": "Y things", "section": "Skills and tooling", "ids": ["gone"], "sessions": [],
               "centroid": [0.0, 1.0], "related": [], "dirty_since": None, "pending": 0}}}
    (hub / "codex" / "state" / "topics.json").write_text(json.dumps(state))
    (hub / "codex" / "state" / "cards.json").write_text("{}")
    st = {"old": row("old", by="new"), "new": row("new"), "keep": row("keep"), "gone": row("gone", live=False),
          "orphan": row("orphan"), "page": row("page", head="CODEX PAGE: t1")}
    vec = {"new": [1, 0], "keep": [1, 0], "orphan": [0.1, 1.0]}
    monkeypatch.setattr(update, "statuses", lambda: st)
    monkeypatch.setattr(update, "texts", lambda ids: {i: {"id": i, "type": "world", "created_at": "2026-12-01",
                                                          "summary": f"text {i}", "tags": "[]"} for i in ids})
    monkeypatch.setattr(update, "embed", lambda ms: np.array([np.array(vec[m["id"]]) / np.linalg.norm(vec[m["id"]])
                                                              for m in ms]))
    rep = update.plan(hub, tmp_path / "w", max_pages=1)
    after = json.loads((hub / "codex" / "state" / "topics.json").read_text())["topics"]
    assert after["t1"]["ids"] == ["new", "keep"]          # successor replaces its predecessor in place
    assert after["t2"]["ids"] == ["orphan"]               # deleted member leaves; orphan joins the nearest topic
    assert rep["orphans_assigned"] == 1 and rep["weak_fits"] == 0
    assert rep["dirty"] == 2 and len(rep["chosen"]) == 1 and rep["backlog_after"] == 1
    task = json.loads((tmp_path / "w" / "pages" / "tasks.jsonl").read_text().splitlines()[0])
    assert "The previous page for this topic was titled" in task["prompt"]
    assert "CODEX PAGE" not in (tmp_path / "w" / "pages" / "inputs" / f"{task['id']}.txt").read_text()
