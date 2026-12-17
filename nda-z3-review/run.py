"""Run extraction + playbook over ContractNLI documents, one JSON line per document (resumable).

  python3 run.py --backend claude --split dev --n 10 --out results/dev_haiku.jsonl
  python3 run.py --backend openai --model inkling-2-mini --split test --out results/test_inkling.jsonl
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from extract import extract, extract_gold
from playbook import evaluate
from schema import verify_quotes

HERE = Path(__file__).resolve().parent


def load(split: str) -> list[dict]:
    path = HERE / "data" / "contract-nli" / f"{split}.json"
    if not path.exists():
        sys.exit(f"{path} missing: run ./fetch_data.sh")
    return sorted(json.load(open(path))["documents"], key=lambda d: d["id"])


def one(doc: dict, args) -> dict:
    err, raw, meta = None, None, {}
    for attempt in range(2):
        try:
            raw, meta = extract(args.backend, doc, args.model, args.base_url)
            err = None
            break
        except Exception as e:  # noqa: BLE001 - recorded per document, retried once
            err = f"{type(e).__name__}: {e}"[:500]
            time.sleep(2)
    facts, stats = verify_quotes(raw or {}, doc["text"])
    gold_raw, _ = extract_gold(doc)
    gold_facts, _ = verify_quotes(gold_raw, doc["text"])
    return {"id": doc["id"], "file_name": doc["file_name"], "chars": len(doc["text"]), "error": err, "meta": meta,
            "raw": raw, "facts": facts, "stats": stats, "gold_facts": gold_facts}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--backend", choices=["openai", "claude", "gold"], required=True)
    ap.add_argument("--model")
    ap.add_argument("--base-url")
    ap.add_argument("--split", default="dev", choices=["train", "dev", "test"])
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--n", type=int)
    ap.add_argument("--workers", type=int, default=1)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    docs = load(args.split)[args.offset:]
    docs = docs[: args.n] if args.n else docs
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    done = {json.loads(l)["id"] for l in out.open()} if out.exists() else set()
    todo = [d for d in docs if d["id"] not in done]
    print(f"{len(done)} done, {len(todo)} to run", flush=True)
    with out.open("a") as f, ThreadPoolExecutor(args.workers) as pool:
        futs = {pool.submit(one, d, args): d["id"] for d in todo}
        for i, fut in enumerate(as_completed(futs), 1):
            rec = fut.result()
            # Z3 is not thread-safe (a threaded run segfaulted, exit 139): solve on the main thread only.
            rec["verdicts"], rec["gold_verdicts"] = evaluate(rec["facts"]), evaluate(rec["gold_facts"])
            f.write(json.dumps(rec) + "\n")
            f.flush()
            print(f"[{i}/{len(todo)}] doc {rec['id']} {rec['meta'].get('seconds', '')}s "
                  f"unverified={len(rec['stats']['unverified'])} err={rec['error']}", flush=True)


if __name__ == "__main__":
    main()
