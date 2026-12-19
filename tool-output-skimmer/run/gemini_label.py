"""Label outputs with a Gemini model through the Cloudflare AI Gateway (same judge prompt as judge_tasks.py).

    python3 run/gemini_label.py DATA.jsonl.gz IDS.txt --work DIR [--model gemini-4-helium] [--n 10]
        [--concurrency 8] [--thinking low] [--max-usd 5 --price-in 1.5 --price-out 1.5]

Per id: DIR/results/<id>.json = {needed, critique, usage}. Resumes (skips ids with a result). DIR/ledger.jsonl
has one row per call with token counts. Stops when the running cost at the stated prices reaches --max-usd.
"""
import argparse, concurrent.futures as cf, json, os, sys, threading, time
from pathlib import Path
import requests
sys.path.insert(0, str(Path(__file__).resolve().parent))
from judge_tasks import SYS, SCHEMA, prompt, load

GATE = (f"https://gateway.ai.cloudflare.com/v1/{os.environ.get('CF_ACCOUNT_ID')}/{os.environ.get('CF_GATEWAY_ID')}"
        "/google-ai-studio/v1beta/models")
HDR = {"cf-aig-authorization": f"Bearer {os.environ.get('CF_API_TOKEN')}", "Content-Type": "application/json"}
SCHEMA_G = {"type": "OBJECT", "properties": {"critique": {"type": "STRING"},
            "needed": {"type": "ARRAY", "items": {"type": "INTEGER"}}},
            "required": ["critique", "needed"], "propertyOrdering": ["critique", "needed"]}


def call(model, text, thinking):
    body = {"systemInstruction": {"parts": [{"text": SYS}]},
            "contents": [{"role": "user", "parts": [{"text": text}]}],
            "generationConfig": {"responseMimeType": "application/json", "responseSchema": SCHEMA_G,
                                 "temperature": 0}}
    if thinking != "none":
        body["generationConfig"]["thinkingConfig"] = {"thinkingLevel": thinking}
    for k in range(4):
        r = requests.post(f"{GATE}/{model}:generateContent", headers=HDR, json=body, timeout=180)
        if r.status_code in (429, 500, 502, 503, 504):
            time.sleep(2 ** k + 1); continue
        return r
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("ids"); ap.add_argument("--work", required=True)
    ap.add_argument("--model", default="gemini-4-helium"); ap.add_argument("--n", type=int, default=0)
    ap.add_argument("--concurrency", type=int, default=8); ap.add_argument("--thinking", default="low")
    ap.add_argument("--max-usd", type=float, default=5.0)
    ap.add_argument("--price-in", type=float, default=1.5); ap.add_argument("--price-out", type=float, default=1.5)
    a = ap.parse_args()
    S = {s["id"]: s for s in load(a.data)}
    ids = [i for i in Path(a.ids).read_text().split() if i in S]
    if a.n:
        ids = ids[:a.n]
    work = Path(a.work); (work / "results").mkdir(parents=True, exist_ok=True)
    todo = [i for i in ids if not (work / "results" / (i.replace(":", "_") + ".json")).exists()]
    lock, spent, stop, stats = threading.Lock(), [0.0], [False], {"ok": 0, "fail": 0}

    def one(i):
        if stop[0]:
            return
        t0 = time.time(); r = call(a.model, prompt(S[i]), a.thinking)
        row = {"id": i, "status": r.status_code, "secs": round(time.time() - t0, 1)}
        try:
            j = r.json(); u = j.get("usageMetadata", {})
            row.update(prompt=u.get("promptTokenCount", 0), out=u.get("candidatesTokenCount", 0),
                       think=u.get("thoughtsTokenCount", 0))
            cost = (row["prompt"] * a.price_in + (row["out"] + row["think"]) * a.price_out) / 1e6
            row["cost"] = cost
            cand = j["candidates"][0]
            txt = "".join(p.get("text", "") for p in cand["content"]["parts"] if not p.get("thought"))
            lab = json.loads(txt)
            (work / "results" / (i.replace(":", "_") + ".json")).write_text(json.dumps(
                {"id": i, "needed": lab["needed"], "critique": lab["critique"], "usage": u}))
            row["ok"] = True
        except Exception as e:
            row["ok"] = False; row["err"] = (r.text[:200] if r.status_code != 200 else repr(e))[:200]
        with lock:
            stats["ok" if row["ok"] else "fail"] += 1; spent[0] += row.get("cost", 0)
            with (work / "ledger.jsonl").open("a") as f:
                f.write(json.dumps(row) + "\n")
            if spent[0] >= a.max_usd:
                stop[0] = True
            if (stats["ok"] + stats["fail"]) % 200 == 0:
                print(f"{stats} spent ${spent[0]:.2f}", flush=True)

    with cf.ThreadPoolExecutor(a.concurrency) as ex:
        list(ex.map(one, todo))
    print(f"done {stats} spent ${spent[0]:.3f} at ${a.price_in}/${a.price_out} per M")


if __name__ == "__main__":
    main()
