#!/usr/bin/env python3
"""Where Core ML places each operation of the Indra models, from MLComputePlan (as ane-workloads/crossenc_coreml.py does).

  python3 placement.py [--out results/placement.json]

For one representative model of each kind (the detector at a typical page size, the recogniser at a mid bucket, the
reading-order model at 128 lines) under CPU_AND_NE: operations per preferred device, the estimated cost share on each,
and which operation types are not on the Neural Engine. Uses the fp16 models in work/cml/ (built by the page runs).
"""
import argparse, json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CACHE = HERE / "work" / "cml"


def plan_for(path: Path):
    import coremltools as ct
    from coremltools.models.compute_plan import MLComputePlan

    model = ct.models.MLModel(str(path), compute_units=ct.ComputeUnit.CPU_AND_NE)  # kept alive until the plan has loaded
    compiled = model.get_compiled_model_path()
    plan = MLComputePlan.load_from_path(path=compiled, compute_units=ct.ComputeUnit.CPU_AND_NE)
    counts, cost, off = {}, {}, {}
    for fn in plan.model_structure.program.functions.values():
        for op in fn.block.operations:
            if op.operator_name == "const":
                continue
            u = plan.get_compute_device_usage_for_mlprogram_operation(op)
            d = type(u.preferred_compute_device).__name__ if u else "none"
            counts[d] = counts.get(d, 0) + 1
            c = plan.get_estimated_cost_for_mlprogram_operation(op)
            if c is not None:
                cost[d] = cost.get(d, 0.0) + c.weight
            if "NeuralEngine" not in d:
                off.setdefault(d, {})
                off[d][op.operator_name] = off[d].get(op.operator_name, 0) + 1
    return {"ops": counts, "cost_share": {k: round(v, 4) for k, v in cost.items()}, "not_on_neural_engine": off}


def pick(kind: str, prefer: str):
    ms = sorted(CACHE.glob(f"{kind}-*.mlpackage"))
    return next((m for m in ms if m.name == f"{kind}-{prefer}.mlpackage"), ms[len(ms) // 2] if ms else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=HERE / "results" / "placement.json")
    a = ap.parse_args()
    res = {}
    for kind, prefer in (("det", "1024x768"), ("rec", "16x512"), ("order", "128")):
        p = pick(kind, prefer)
        if p is None:
            res[kind] = {"error": "no model built"}
            continue
        res[kind] = {"model": p.name, **plan_for(p)}
        print(kind, res[kind]["model"], res[kind]["ops"], res[kind]["cost_share"], flush=True)
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
