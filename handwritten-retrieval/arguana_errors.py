"""Where the final ArguAna system misses. Reads document ids for diagnosis only:
`<split>-<category>-<debate>-<pro|con><nn><a|b>` gives the debate and the side."""
import collections
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from arguana import ArguAna, build_views, unit_scale  # noqa: E402
from common import save_json, HERE  # noqa: E402

E = ArguAna()
V = build_views(E)
M3 = (sum(unit_scale(E, V[k]) for k in ("word", "charwb", "lsa")) / 3).astype(np.float32)
S = (E.sinkhorn(M3, t=0.25) + 6 * np.log(1 - 0.999 * E.P)[None, :])[E.qdoc]
di = {d: i for i, d in enumerate(E.dids)}
debate = lambda d: d.rsplit("-", 1)[0]  # noqa: E731
side = lambda d: d.rsplit("-", 1)[1][:3]  # noqa: E731
c = collections.Counter()
ranks = []
for qi, q in enumerate(E.qids):
    rel = next(iter(E.test[q]))
    if rel not in di:
        c["relevant_missing_from_corpus"] += 1
        continue
    s = S[qi].copy()
    s[E.mask[E.qdoc[qi]]] = -np.inf
    rank = int((s > s[di[rel]]).sum())
    ranks.append(rank)
    if rank == 0:
        c["top1_correct"] += 1
        continue
    top = E.dids[int(np.argmax(s))]
    if E.texts[di[top]] == E.texts[di[rel]]:
        c["top1_exact_copy_of_reply"] += 1
    elif debate(top) != debate(rel):
        c["top1_other_debate"] += 1
    elif top.endswith("a"):
        c["top1_same_debate_point"] += 1
    elif side(top) == side(rel):
        c["top1_same_debate_reply_same_side"] += 1
    else:
        c["top1_same_debate_reply_other_side"] += 1
    if E.P[di[rel]] > 0:
        c["missed_reply_looks_like_point"] += 1
ranks = np.array(ranks)
out = dict(c, n=len(E.qids), rank_2_to_5=int(((ranks >= 1) & (ranks < 5)).sum()),
           rank_over_100=int((ranks >= 100).sum()))
print(out)
save_json(out, HERE / "results" / "arguana_errors.json")
