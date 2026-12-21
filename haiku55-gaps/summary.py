"""Pool results.json over cases and effort, and examples.json over prompts, into summary.json ("passed/runs")."""
import collections
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main() -> None:
    out = {"gaps": {}, "examples": {}, "per_example": {}}
    for gap, cases in json.loads((HERE / "results.json").read_text()).items():
        runs, checks = collections.defaultdict(lambda: [0, 0]), collections.defaultdict(lambda: [0, 0])
        for arms in cases.values():
            for arm, efforts in arms.items():
                for e, c in efforts.items():
                    for key in (arm, f"{arm}_{e}"):
                        runs[key][0] += c["all_pass"]
                        runs[key][1] += c["runs"]
                        checks[key][0] += c["checks_passed"]
                        checks[key][1] += c["checks"]
        out["gaps"][gap] = {k: {"runs": f"{v[0]}/{v[1]}", "checks": f"{checks[k][0]}/{checks[k][1]}"} for k, v in sorted(runs.items())}
    total, per = collections.defaultdict(lambda: [0, 0]), collections.defaultdict(lambda: [0, 0])
    for name, models in json.loads((HERE / "examples.json").read_text()).items():
        if not isinstance(models, dict):
            continue
        kind = "heldout" if "held-out" in name else "tuned"
        for m, arms in models.items():
            for arm, c in arms.items():
                k = m.replace("-", "_")
                for d, key in ((total, f"{kind}_{k}_{arm}"), (per, f"{name.split(' ')[0]}|{k.split('_')[0]}_{arm}")):
                    d[key][0] += c["runs_all_pass"]
                    d[key][1] += c["runs"]
    out["examples"] = {k: f"{a}/{b}" for k, (a, b) in sorted(total.items())}
    for k, (a, b) in sorted(per.items()):
        n, arm = k.split("|")
        out["per_example"].setdefault(n, {})[arm] = f"{a}/{b}"
    (HERE / "summary.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
