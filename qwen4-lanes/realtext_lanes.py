#!/usr/bin/env python3
"""Aggregate decode rate of a running llama-server under N concurrent real-text requests.

llama-batched-bench feeds random token ids, so its expert routing is close to uniform
random. This script sends real text instead, so routing has whatever locality real
prompts have. Each lane gets a different slice of METHODS.md as its prompt, decodes a
fixed number of tokens (ignore_eos), and the script reports aggregate tok/s.

    python3 qwen4-lanes/realtext_lanes.py --url http://127.0.0.1:8080 \
        --lanes 1,8,32,64 --n-predict 256 --out qwen4-lanes/results/realtext.jsonl

Stdlib only. The server must have been started with --parallel >= the largest lane count.
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import json
import pathlib
import statistics
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent


def prompts(n: int, chars: int, source: pathlib.Path) -> list[str]:
    text = source.read_text(encoding="utf-8")
    step = max(1, (len(text) - chars) // max(1, n))
    return [text[i * step : i * step + chars] for i in range(n)]


def one(url: str, prompt: str, n_predict: int, timeout: float) -> dict:
    body = json.dumps({
        "prompt": prompt,
        "n_predict": n_predict,
        "ignore_eos": True,
        "temperature": 0,
        "cache_prompt": False,
    }).encode()
    req = urllib.request.Request(url.rstrip("/") + "/completion", data=body,
                                 headers={"Content-Type": "application/json"})
    t0 = time.monotonic()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        out = json.load(r)
    t = out.get("timings", {})
    return {
        "wall_s": time.monotonic() - t0,
        "prompt_n": t.get("prompt_n"),
        "prompt_ms": t.get("prompt_ms"),
        "predicted_n": t.get("predicted_n"),
        "predicted_ms": t.get("predicted_ms"),
    }


def run(url: str, lanes: int, ps: list[str], n_predict: int, timeout: float) -> dict:
    t0 = time.monotonic()
    with cf.ThreadPoolExecutor(max_workers=lanes) as ex:
        rs = list(ex.map(lambda p: one(url, p, n_predict, timeout), ps[:lanes]))
    wall = time.monotonic() - t0
    pred = [r["predicted_n"] for r in rs if r["predicted_n"]]
    pms = [r["predicted_ms"] for r in rs if r["predicted_ms"]]
    if len(pred) != lanes or len(pms) != lanes:
        return {"lanes": lanes, "error": "missing timings", "results": rs}
    return {
        "lanes": lanes,
        "tokens": sum(pred),
        "wall_s": round(wall, 2),
        # each lane's predicted_ms spans the shared decode period, so total tokens over
        # the slowest lane's decode time is a conservative aggregate decode rate
        "agg_decode_tok_s": round(sum(pred) / (max(pms) / 1000), 1),
        "per_lane_tok_s_median": round(statistics.median(n / (ms / 1000) for n, ms in zip(pred, pms)), 1),
        "agg_wall_tok_s": round(sum(pred) / wall, 1),
        "prompt_n_median": statistics.median(r["prompt_n"] or 0 for r in rs),
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8080")
    ap.add_argument("--lanes", default="1,8,32,64")
    ap.add_argument("--n-predict", type=int, default=256)
    ap.add_argument("--chars", type=int, default=1500, help="prompt length in characters (~350 tokens)")
    ap.add_argument("--source", type=pathlib.Path, default=ROOT / "METHODS.md")
    ap.add_argument("--timeout", type=float, default=1800)
    ap.add_argument("--out", type=pathlib.Path)
    a = ap.parse_args()
    lanes = [int(x) for x in a.lanes.split(",")]
    ps = prompts(max(lanes), a.chars, a.source)
    one(a.url, ps[0], 16, a.timeout)  # warm-up, not recorded
    for n in lanes:
        res = run(a.url, n, ps, a.n_predict, a.timeout)
        print(json.dumps(res), flush=True)
        if a.out:
            a.out.parent.mkdir(parents=True, exist_ok=True)
            with a.out.open("a") as f:
                f.write(json.dumps(res) + "\n")


if __name__ == "__main__":
    main()
