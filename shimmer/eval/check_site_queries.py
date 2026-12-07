"""Check that no reworded query contains a 4+-letter word (or its plural/-ing/-ed form) found in the chunk text or title."""
import json, gzip, re, collections, sys

OUT = '/home/user/experiments/shimmer/eval/data/site_queries.json'
CORPUS = '/tmp/claude-0/s/871167151740/scratchpad/site-search/corpus.jsonl.gz'

def stem(w):
    for suf in ('ing', 'ed', 'es', 's'):
        if w.endswith(suf) and len(w) - len(suf) >= 3:
            return w[:-len(suf)]
    return w

def words(s):
    return re.findall(r'[a-z]+', s.lower())

chunks = {}
for line in gzip.open(CORPUS, 'rt'):
    r = json.loads(line)
    chunks[r['chunk_id']] = r

qs = json.load(open(OUT))
counts = collections.Counter((q['type'], q['source']) for q in qs)
offenders = []
for q in qs:
    if q['type'] != 'reworded':
        continue
    c = chunks[q['chunk_id']]
    stems = {stem(w) for w in words(c['text'] + ' ' + c['title'])}
    hits = [w for w in words(q['query']) if len(w) >= 4 and stem(w) in stems]
    if hits:
        offenders.append((q['qid'], q['query'], hits))
for o in offenders:
    print('OFFENDER', o)
print('reworded queries checked:', sum(1 for q in qs if q['type'] == 'reworded'))
print('offending reworded queries:', len(offenders))
print('per type/source counts:')
for k in sorted(counts):
    print('  ', k, counts[k])
sys.exit(1 if offenders else 0)
