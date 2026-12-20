"""Collects the headline numbers from the results files into results/summary.json (what RESULTS.md cites)."""
import json
from pathlib import Path

R = Path(__file__).resolve().parent.parent / "results"
load = lambda n: json.loads((R / n).read_text())
par, bug, mac, iso, leak = load("parity.json"), load("parity_bug_injection.json"), load("mac.json"), load("isotropy.json"), load("leak.json")
s = {
    "swiftshader_worst_rel": par["worst_rel"],
    "swiftshader_fixtures": len(par["results"]),
    "bug_injection_worst_rel": bug["worst_rel"],
    "bug_injection_best_rel": min(r["rel"] for r in bug["results"]),
    "mac_worst_rel": mac["worst_rel"],
    "mac_fixtures": len(mac["parity"]),
    "mac_ms_512_ref": mac["timing_by"]["n512_ref"]["median_ms"],
    "mac_ms_512_tent": mac["timing_by"]["n512_tent"]["median_ms"],
    "mac_ms_256_tent": mac["timing_by"]["n256_tent"]["median_ms"],
    "mac_pipelined_512_tent": mac["timing_by"]["n512_tent"]["pipelined_ms"],
    "mac_pipelined_256_tent": mac["timing_by"]["n256_tent"]["pipelined_ms"],
    "mb_512": mac["timing_by"]["n512_tent"]["mb"],
    "mb_256": mac["timing_by"]["n256_tent"]["mb"],
    "far_field": {m: iso["modes"][m]["48"] for m in iso["modes"]},
    "far_field_32": {m: iso["modes"][m]["32"] for m in iso["modes"]},
    "tent0_bias_pct": round((iso["modes"]["tent0"]["48"]["mean"] - 1) * 100, 1),
    "leak_max": max(max(c["ref"], c["tent"]) for c in leak["cases"]),
    "leak_cases": len(leak["cases"]),
}
(R / "summary.json").write_text(json.dumps(s, indent=1))
print(json.dumps(s, indent=1))
