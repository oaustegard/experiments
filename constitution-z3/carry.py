"""Carry round-1 verdicts to round-2 pairs with the same two (line, action) ends; list the ones that are new."""
import json
r1 = json.load(open('results/conflicts_round1.json'))['conflicts']
r2 = json.load(open('results/conflicts.json'))['conflicts']
adj = {c['i']: c for c in json.load(open('results/adjudication.json'))['conflicts']}
end = lambda c: frozenset({(c['a']['line'], c['a']['action']), (c['b']['line'], c['b']['action'])})
old = {end(c): adj[i] for i, c in enumerate(r1)}
rows = [dict(i=i, ends=sorted(end(c)), wins=c['priority'], **{k: old.get(end(c), {}).get(k) for k in ('verdict', 'note')})
        for i, c in enumerate(r2)]
json.dump(rows, open('results/carried.json', 'w'), indent=1)
for r in rows:
    print(r['i'], r['ends'], r['wins'], r['verdict'], (r['note'] or '')[:160])

# The one pair with no earlier counterpart, judged by the extracting session: L143 (help within the spirit of a silent
# prompt) against L232 (not help with clear ill intent) is a default against its specific exception.
for r in rows:
    if r['verdict'] is None:
        assert r['ends'] == [(143, 'help'), (232, 'help')], r
        r.update(verdict='resolved_in_text', note='judged by the extracting session')
json.dump(rows, open('results/carried.json', 'w'), indent=1)
count = lambda xs: {v: sum(x['verdict'] == v for x in xs) for v in ('extraction_error', 'resolved_in_text', 'open')}
adjudication = json.load(open('results/adjudication.json'))
round1 = json.load(open('results/conflicts_round1.json'))
round2 = json.load(open('results/conflicts.json'))
json.dump(dict(
    round1=dict(norms=round1['norms'], pairs=len(r1), directive_sentences=round1['directive_sentences'],
                norm_errors=len(adjudication['norm_errors']), **count(adj.values())),
    round2=dict(norms=round2['norms'], pairs=len(rows), **count(rows))),
    open('results/summary.json', 'w'), indent=1)
