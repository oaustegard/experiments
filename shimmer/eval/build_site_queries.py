"""Build the austegard.com unified-search eval set (450 queries) from the sampled chunks.

Inputs are the hand-written query batches (b00..b05 JSON, rows of [sample_index, free, reworded, nav])
and sample.json (the 150 sampled documents with their longest chunk). The queries were written by
reading each chunk; no model or API was called.
"""
import glob, json, random, gzip, sys, collections, os

SCRATCH = '/tmp/claude-0/s/871167151740/scratchpad/site-q/'
CORPUS = '/tmp/claude-0/s/871167151740/scratchpad/site-search/corpus.jsonl.gz'
OUT = '/home/user/experiments/shimmer/eval/data/site_queries.json'

def sample_docs():
    recs = [json.loads(l) for l in gzip.open(CORPUS, 'rt')]
    by = collections.defaultdict(list)
    dsrc = {}
    for r in recs:
        by[r['doc_id']].append(r)
        dsrc.setdefault(r['doc_id'], r['source'])
    rng = random.Random(7)
    out = []
    for src, n in [('austegard.com', 50), ('muninn', 50), ('repo', 50)]:
        ids = sorted(d for d, s in dsrc.items() if s == src)
        for d in rng.sample(ids, n):
            ch = max(by[d], key=lambda r: len(r['text']))
            out.append({'doc_id': d, 'source': src, 'chunk': ch})
    return out

if __name__ == '__main__':
    samp = json.load(open(SCRATCH + 'sample.json'))
    # sample.json was produced by the same seed-7 sampler; check it against a fresh draw
    fresh = sample_docs()
    assert [s['chunk']['chunk_id'] for s in samp] == [s['chunk']['chunk_id'] for s in fresh], 'sample drift'
    rows = []
    for f in sorted(glob.glob(SCRATCH + 'b*.json')):
        rows += json.load(open(f))
    rows.sort(key=lambda r: r[0])
    assert [r[0] for r in rows] == list(range(150))
    out = []
    for idx, free, reworded, nav in rows:
        c = samp[idx]['chunk']
        base = {'doc_id': c['doc_id'], 'url': c['url'], 'source': c['source'], 'chunk_id': c['chunk_id']}
        for typ, q in [('free', free), ('reworded', reworded), ('nav', nav)]:
            out.append({'qid': f'{typ}-{idx:03d}', 'type': typ, 'query': q, **base})
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, 'w'), ensure_ascii=False, indent=1)
    print('wrote', len(out), 'queries to', OUT)
