"""Collect the headline numbers and the published reference numbers into results/summary.json."""
import json
from common import RESULTS, save_json
A = json.load(open(RESULTS / "arguana.json")); S = json.load(open(RESULTS / "scifact.json")); N = json.load(open(RESULTS / "nfcorpus.json"))
X = json.load(open(RESULTS / "ablation_no_external.json"))
ref = {  # from the gist's table (jxmorris12, e46b73b75415f98a3e25c435a5d6f8d8)
    "bm25_beir": {"arguana": 31.5, "scifact": 66.5, "nfcorpus": 32.5},
    "cde": {"arguana": 54.9, "scifact": 72.8, "nfcorpus": 36.5},
    "astra": {"arguana": 76.38, "scifact": 75.61, "nfcorpus": 41.18},
}
ours = {"arguana": A["matched"]["test"], "scifact": S["fusion_feedback"]["test"], "nfcorpus": N["fusion"]["test"]}
labels = {"scifact": S["fusion_plus_label_vote"]["test"], "nfcorpus": N["fusion_plus_label_vote"]["test"]}
out = {"reference": ref, "label_free": ours, "with_training_label_features": labels,
       "minus_cde": {k: round(ours[k] - ref["cde"][k], 2) for k in ours},
       "minus_astra": {k: round(ours[k] - ref["astra"][k], 2) for k in ours},
       "astra_minus_ours": {k: round(ref["astra"][k] - ours[k], 2) for k in ours},
       "external_resource_gain_test": {"scifact": round(S["fusion"]["test"] - X["scifact"]["test"], 2),
                                       "nfcorpus": round(N["fusion"]["test"] - X["nfcorpus"]["test"], 2)},
       "feedback_gain_test": {"scifact": round(S["fusion_feedback"]["test"] - S["fusion"]["test"], 2)},
       "n_pubmed_abstracts": 1548490}
def gain(d, part, a, b): return round(d["twin_split"][part][b] - d["twin_split"][part][a], 2)
out["label_gain"] = {
    "scifact": {p: gain(S, p, "fusion_feedback", "fusion_plus_label_vote") for p in ("twin", "no_twin", "shares_relevant_doc", "no_shared_relevant_doc")},
    "nfcorpus": {p: gain(N, p, "fusion", "fusion_plus_label_vote") for p in ("twin", "no_twin", "tercile_low", "tercile_mid", "tercile_high")},
}
out["scifact_lambdamart_gain"] = {p: gain(S, p, "fusion_feedback", "lambdamart_labelfree_features") for p in ("twin", "no_twin")}
out["scifact_lambdamart_gain"]["all"] = round(S["lambdamart_labelfree_features"]["test"] - S["fusion_feedback"]["test"], 2)
out["nfcorpus_lambdamart_gain"] = {"all": round(N["lambdamart_labelfree_features"]["test"] - N["fusion"]["test"], 2),
                                   "dev": round(N["lambdamart_labelfree_features"]["dev"] - N["fusion"]["dev"], 2)}
out["nfcorpus_dev_gain_over_bm25"] = round(N["fusion"]["dev"] - N["bm25"]["dev"], 2)
out["arguana_steps"] = {"reply_cue": round(A["fused_plus_reply_cue"]["test"] - A["fused_views"]["test"], 2),
                        "matching": round(A["matched"]["test"] - A["fused_plus_reply_cue"]["test"], 2),
                        "val_minus_test": round(A["matched"]["val_pairs"] - A["matched"]["test"], 2)}
save_json("summary.json", out)
print(json.dumps(out, indent=1))
