"""Arm 3, step 1: sample FictionalQA events and write the fact-table writer's tasks.

    python3 arm3_prep.py            # writes arm3/sample.json and arm3/tasks.jsonl

The sample is 20 of the 100 invented events (seed 0): their 300 documents and 1,500 four-option
questions. Each writer task shows one event's 15 documents and nothing else; the writer returns
{"facts": [...]} as structured output. Run the tasks with the headless runner:

    S=/mnt/skills/user/dispatching-subagents/scripts/headless_fanout.py
    python3 $S run arm3/tasks.jsonl --work arm3/writer --model opus --tools "" --concurrency 4 --max-usd 40
"""
from __future__ import annotations

import json

import numpy as np
import pandas as pd

from common import DATA, ROOT

N_EVENTS, SEED = 20, 0
OUT = ROOT / "arm3"

SYSTEM = """You compile a table of facts from a set of documents.

A separate program will answer four-option multiple-choice questions about these documents by plain lookup. For each option it finds the single line of your table that best matches the question plus that option, and it picks the option whose best line matches best. It reads nothing but your table. You will not see the questions.

Rules:
- One fact per line. Each line is a plain declarative sentence that stands alone: name the people, organizations, places, dates and quantities in full, with no pronouns and no reference to "the document" or "the article".
- Use only what the documents state. Add no outside knowledge and nothing the documents do not say.
- Cover everything a question could check: who, what, when, where, how many, why, stated causes and consequences, names, titles, roles, figures, and what named people are quoted as saying. Include details that appear in only one document.
- Where documents disagree, write each version as its own line.
- There is no limit on the number of lines.

Return the table as the `facts` array, one string per fact."""

SCHEMA = {"type": "object", "properties": {"facts": {"type": "array", "items": {"type": "string"}, "minItems": 20}},
          "required": ["facts"], "additionalProperties": False}


def main() -> None:
    fic = pd.read_parquet(DATA / "fictionalqa" / "fictions.parquet")
    mcq = pd.read_parquet(DATA / "fictionalqa" / "gend_mcq_w_grades_03-01-26.parquet")
    events = sorted(fic["event_id"].unique())
    pick = sorted(np.random.default_rng(SEED).choice(events, N_EVENTS, replace=False).tolist())
    fic, mcq = fic[fic["event_id"].isin(pick)], mcq[mcq["event_id"].isin(pick)]
    OUT.mkdir(exist_ok=True)
    questions = []
    for r in mcq.sort_values("question_id").itertuples():
        q = r.input.split("Question:", 1)[1].rsplit("Answer:", 1)[0].strip()
        choices = [str(c) for c in r.topk_choices]
        assert len(choices) == 4 and choices[int(r.target_idx)] == str(r.target), r.question_id
        questions.append({"id": r.question_id, "event": r.event_id, "doc": r.fiction_id, "question": q,
                          "options": choices, "answer": int(r.target_idx),
                          "blind": float(r.blind_grade_avg), "informed": float(r.informed_grade_avg)})
    docs = [{"id": r.fiction_id, "event": r.event_id, "style": r.style, "text": r.fiction}
            for r in fic.sort_values("fiction_id").itertuples()]
    (OUT / "sample.json").write_text(json.dumps({"events": pick, "docs": docs, "questions": questions}, indent=1))
    with open(OUT / "tasks.jsonl", "w") as f:
        for ev in pick:
            body = "\n\n".join(f"=== Document {i + 1} of 15 ({d['style']}) ===\n{d['text'].strip()}"
                               for i, d in enumerate(x for x in docs if x["event"] == ev))
            f.write(json.dumps({"id": ev, "system_prompt": SYSTEM, "json_schema": SCHEMA, "tools": "", "timeout": 1500,
                                "prompt": f"{body}\n\n=== End of documents ===\n\nCompile the table of facts for these 15 documents."}) + "\n")
    chars = sum(len(d["text"]) for d in docs)
    print(json.dumps({"events": len(pick), "docs": len(docs), "questions": len(questions), "doc_chars": chars,
                      "mean_blind": float(np.mean([q["blind"] for q in questions])),
                      "mean_informed": float(np.mean([q["informed"] for q in questions])),
                      "answer_position_counts": np.bincount([q["answer"] for q in questions], minlength=4).tolist()}, indent=1))


if __name__ == "__main__":
    main()
