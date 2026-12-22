"""Run every checking arm on the three documents and score each against the gold.

    python3 run.py --model MODEL [--reps 3]

Each model call is a headless `claude -p` with no tools, so it sees only the text put in its prompt. Replies are
saved under results/raw/ and reused on a rerun.
"""
import argparse
import json
import re
import subprocess
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import gold
import make
import rules

HERE = Path(__file__).parent
RAW = HERE / "results" / "raw"
SYSTEM = "You follow the instructions in the message and output only what they ask for."

REVIEW = """Someone else turned the policy document below into rules, following the encoding instructions. Attack their
work: check every rule against what the text says (force, action, condition, exception, limits stated in other
sentences) and every sentence for a missing rule. Output one line per faulty sentence, `S<n> ; what is wrong`, or the
single word NONE.
"""
PATCH = """Below are rules you extracted from the policy document and a reviewer's findings. Correct the rules where the
reviewer is right and keep them as they are otherwise. Output the complete corrected list of rule lines.
"""
ADJUDICATE = """Two people extracted rules from the policy document independently and differ on the sentences listed at the
end. For each listed sentence write the correct rule lines, which may match either version or neither. Write
`S<n> ; none` for a listed sentence that gives no rule. Output only lines for the listed sentences.
"""
READER = """Answer questions about the policy document below. Each question names the situations that are true (every other
situation in the vocabulary is false) and one action. Say what the document makes of that action in that situation,
using the words must (required), not (forbidden), neednot (the text says it may be left undone), may (the text
permits it) or none (the text does not address it). Give all that apply, one line per question: `Q1 ; must, may`.
"""


def call(tag, prompt, model):
    path = RAW / f"{tag}.json"
    if path.exists():
        return json.loads(path.read_text())
    cmd = ["claude", "-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
           "--system-prompt", SYSTEM, "--model", model, "--output-format", "json"]
    for attempt in (1, 2):
        with tempfile.TemporaryDirectory() as cwd:
            p = subprocess.run(cmd, input=prompt, capture_output=True, text=True, cwd=cwd, timeout=600)
        out = json.loads(p.stdout) if p.stdout.startswith("{") else {}
        if p.returncode == 0 and out.get("result") and not out.get("is_error"):
            break
        if attempt == 2:
            raise RuntimeError(f"{tag}: exit {p.returncode} {p.stderr[-500:]} {out.get('result')}")
    rec = dict(text=out["result"], cost=out["total_cost_usd"], output_tokens=out["usage"]["output_tokens"])
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rec, indent=1))
    return rec


class Unit:
    common, review_head, prefix, narrow = make.COMMON, REVIEW, "", True

    def __init__(self, key, rep, model):
        self.key, self.rep, self.model = key, rep, model
        self.doc = rules.Doc(key)
        self.text = make.document(self.doc)
        self.vocab = make.vocabulary(self.doc)
        self.calls, self.bad = {}, {}

    def ask(self, name, prompt):
        rec = call(f"{self.prefix}{self.key}/r{self.rep}/{name}", prompt, self.model)
        self.calls[name] = rec
        return rec["text"]

    def base(self, head=None):
        head = head or self.common + make.WIDE
        return f"{head}\n--- vocab.txt\n{self.vocab}\n--- doc.md\n{self.text}"

    def read(self, name, text):
        r, links, bad = self.doc.parse(text)
        self.bad[name] = len(bad)
        return r, links

    def lines(self, rs, sids=None):
        order = sorted((r for r in rs if sids is None or r["sid"] in sids), key=lambda r: int(r["sid"][1:]))
        return "".join(f"{r['sid']} ; {r['force']} ; {r['action']} ; {r['when']} ; {r['unless']}\n" for r in order) or "(none)\n"

    def flagged(self, text):
        return {m for m in re.findall(r"^\W*(S\d+)\b", text, re.M) if m in self.doc.sentences}

    def reextract(self, name, rs, sids):
        """Fresh extraction of the named sentences; the caller's old rules for them are not shown."""
        if not sids:
            return list(rs)
        ask = self.base() + f"\n\nGive rule lines only for these sentences: {', '.join(sorted(sids))}."
        new, _ = self.read(name, self.ask(name, ask))
        return [r for r in rs if r["sid"] not in sids] + [r for r in new if r["sid"] in sids]

    def review(self, name, rs, sids=None):
        only = f"\nReport only on these sentences: {', '.join(sorted(sids))}.\n" if sids else ""
        text = self.ask(name, self.base(self.review_head + only + "\n" + self.common + make.WIDE) + "\n--- their rules\n" + self.lines(rs, sids))
        return self.flagged(text), text

    def run(self):
        ex = {n: self.read(n, self.ask(n, self.base())) for n in ("e1", "e2", "e3")}
        if self.narrow:
            ex["narrow"] = self.read("narrow", self.ask("narrow", self.base(self.common + make.NARROW)))
        first, links = ex["e1"]
        arms, detect = {}, {}

        def add(arm, rs, ls, calls):
            arms[arm] = (rs, ls, calls)

        if self.narrow:
            add("narrow format", *ex["narrow"], ["narrow"])
        add("single extraction", first, links, ["e1"])

        flags, findings = self.review("review", first)
        detect["reviewer"] = flags
        patched, _ = self.read("patch", self.ask("patch", self.base(PATCH + "\n" + self.common + make.WIDE)
                                                 + "\n--- your rules\n" + self.lines(first) + "\n--- reviewer\n" + findings))
        add("review, extractor patches", patched, links, ["e1", "review", "patch"])

        cur = self.reextract("blind", first, flags)
        used = ["e1", "review"] + (["blind"] if flags else [])
        add("review, blind re-extraction", cur, links, list(used))
        changed = set(flags)
        for n in (1, 2):
            if not changed:
                break
            again, _ = self.review(f"check{n}", cur, changed)
            used.append(f"check{n}")
            again &= changed
            if again:
                cur = self.reextract(f"blind{n}", cur, again)
                used.append(f"blind{n}")
            changed = again
        add("review, blind re-extraction, repeated", cur, links, used)

        qs = rules.scenarios(self.doc, first)
        questions = "".join(f"{q['q']}: true: {', '.join(q['true']) or 'nothing'}. Action: {q['action']}.\n" for q in qs)
        reply = self.ask("reader", f"{READER}\n--- vocab.txt\n{self.vocab}\n--- doc.md\n{self.text}\n--- questions\n{questions}")
        answers = {m[0]: set(re.findall(r"neednot|must|not|may|none", m[1]))
                   for m in re.findall(r"^\W*(Q\d+)\W*;\s*(.+)$", reply, re.M)}
        asked = [q for q in qs if q["q"] in answers]
        flags = rules.mismatches(self.doc, first, asked, answers)
        detect["solver scenarios"] = flags
        add("scenario test, blind re-extraction", self.reextract("blind_z", first, flags), links,
            ["e1", "reader"] + (["blind_z"] if flags else []))

        second = ex["e2"][0]
        differ = {r["sid"] for a, b in ((first, second), (second, first))
                  for i, r in enumerate(a) if i not in rules.match(a, b)}
        detect["two extractions disagree"] = differ
        merged = list(first)
        if differ:
            text = self.ask("adjudicate", self.base(ADJUDICATE + "\n" + self.common + make.WIDE)
                            + "\n--- version A\n" + self.lines(first, differ) + "\n--- version B\n" + self.lines(second, differ)
                            + f"\n--- sentences: {', '.join(sorted(differ))}\n")
            new, _ = self.read("adjudicate", text)
            merged = [r for r in first if r["sid"] not in differ] + [r for r in new if r["sid"] in differ]
        add("two extractions, disagreements adjudicated", merged, links,
            ["e1", "e2"] + (["adjudicate"] if differ else []))

        sets = [ex[n][0] for n in ("e1", "e2", "e3")]
        vote = []
        for i, rs in enumerate(sets):
            seen = [rules.match(rs, other) for other in sets]
            for j, r in enumerate(rs):
                if sum(j in h for h in seen) >= 2 and not rules.match([r], vote):
                    vote.append(r)
        pairs = [{(a, b) for a, b, _ in ex[n][1]} for n in ("e1", "e2", "e3")]
        vlinks = [l for l in {l for n in ("e1", "e2", "e3") for l in ex[n][1]} if sum((l[0], l[1]) in p for p in pairs) >= 2]
        add("three extractions, majority vote", vote, vlinks, ["e1", "e2", "e3"])

        meta = dict(doc=self.key, rep=self.rep, unreadable=self.bad, questions=len(qs), unanswered=len(qs) - len(asked),
                    spent=round(sum(c["cost"] for c in self.calls.values()), 4))
        return self.finish(meta, arms, detect)

    def finish(self, out, arms, detect):
        out["as written"] = self.scored(self.doc, arms, detect, list)
        fair = rules.Doc(self.key)
        rules.adjust(fair, self.key)
        out["adjusted"] = self.scored(fair, arms, detect, rules.strip)
        return out

    def scored(self, doc, arms, detect, norm):
        wrong0 = rules.wrong_sentences(doc, norm(arms["single extraction"][0]))
        out = dict(arms={}, detect={})
        for arm, (rs, ls, calls) in arms.items():
            rs = norm(rs)
            wrong = rules.wrong_sentences(doc, rs)
            out["arms"][arm] = dict(rules.score(doc, rs, ls), wrong_sentences=sorted(wrong),
                                    fixed=len(wrong0 - wrong), broke=len(wrong - wrong0), calls=len(calls),
                                    cost=round(sum(self.calls[c]["cost"] for c in calls), 4))
        for name, flags in detect.items():
            out["detect"][name] = dict(flagged=len(flags), wrong=len(wrong0), hit=len(flags & wrong0))
        return out


def run_unit(unit):
    return Unit(*unit).run()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--reps", type=int, default=3)
    a = ap.parse_args()
    units = [(k, r, a.model) for r in range(1, a.reps + 1) for k in gold.DOCS]
    with ProcessPoolExecutor(6) as pool:  # processes: z3's shared context segfaults across threads
        results = list(pool.map(run_unit, units))
    (HERE / "results" / "scores.json").write_text(json.dumps(results, indent=1))
    print("done", len(results), "units, spent", round(sum(r["spent"] for r in results), 2))


if __name__ == "__main__":
    main()
