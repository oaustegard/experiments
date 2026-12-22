"""Count the two reviews: adjudication.json judged the first-pass norms, rejudge.json the corrected ones."""
import json

load = lambda name: json.load(open(f"results/{name}.json"))
VERDICTS = ("extraction_error", "resolved_in_text", "open")


def counts(conflicts_file, review_file):
    run, review = load(conflicts_file), load(review_file)
    assert len(run["conflicts"]) == len(review["conflicts"])
    errors = review["norm_errors"]
    return dict(norms=run["norms"], pairs=len(run["conflicts"]), directive_sentences=run["directive_sentences"],
                norm_errors=len(errors), major_errors=sum(e.get("severity") == "major" for e in errors),
                **{v: sum(c["verdict"] == v for c in review["conflicts"]) for v in VERDICTS})


summary = dict(round1=counts("conflicts_round1", "adjudication"), round2=counts("conflicts", "rejudge"))
del summary["round1"]["major_errors"]   # the first review gave its severity split in prose (23 major), not in the file
json.dump(summary, open("results/summary.json", "w"), indent=1)
print(json.dumps(summary))
