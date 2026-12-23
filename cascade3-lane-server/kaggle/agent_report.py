"""Compare arms of agent_job.py: python3 agent_report.py DIR [DIR ...]   (DIR holds runs/*.json from `kaggle_job.py pull`)"""
import json
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

rows = [json.loads(p.read_text()) for d in sys.argv[1:] for p in Path(d).rglob("runs/*.json")]
arms = defaultdict(list)
for r in rows:
    arms[r["arm"]].append(r)
print(f"{'arm':8} {'set':5} {'passed':>7} {'median tokens':>13} {'mean':>7} {'turns':>5} {'thinking':>8} {'wall s':>6}  failed")
for a, rs in arms.items():
    for kind in ("bolt", "own"):
        x = [r for r in rs if r["task"].startswith(kind)]
        if x:
            print(f"{a:8} {kind:5} {sum(r['pass'] for r in x):3}/{len(x):<3} {st.median(r['tokens'] for r in x):13.0f} {st.mean(r['tokens'] for r in x):7.0f} "
                  f"{st.median(r['turns'] for r in x):5.0f} {st.median(r['think_chars'] for r in x):8.0f} {st.median(r['wall_s'] for r in x):6.0f}  "
                  + " ".join(r["task"].split("-", 1)[1] + ("(limit)" if r["end"] == "limit" else "") for r in x if not r["pass"]))
print("\ntokens by task")
names = list(arms)
print(f"{'':16}" + "".join(f"{a:>12}" for a in names))
for t in sorted({r["task"] for r in rows}):
    cell = {a: [r for r in arms[a] if r["task"] == t] for a in names}
    print(f"{t:16}" + "".join(f"{','.join(('' if r['pass'] else 'x') + str(r['tokens']) for r in cell[a]) or '-':>12}" for a in names))
