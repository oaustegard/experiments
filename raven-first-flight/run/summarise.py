#!/usr/bin/env python3
"""Side results into results/summary.json: the uncertain constants, and the post-hoc run with each wingbeat given.  python3 run/summarise.py"""
import glob, json, os, statistics as st
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); load = lambda n: [r for f in sorted(glob.glob(os.path.join(R, 'results', n + '.part*.json'))) for r in json.load(open(f))]
cmp_ = json.load(open(os.path.join(R, 'results/comparison.json'))); rows = {r['key']: r for r in cmp_['species']}
sens = {}
for r in load('sensitivity'): sens.setdefault(r['change'], []).append(r)
S = {k: dict(speed=[round(min(x['speed'] for x in v), 2), round(max(x['speed'] for x in v), 2)], f=[round(min(x['f'] for x in v), 2), round(max(x['f'] for x in v), 2)], best_speed=round(min(v, key=lambda x: x['cot'])['speed'], 2), n=len(v)) for k, v in sens.items()}
g = {}
for r in load('given_wingbeat'):
    if r.get('cot') is not None and (r['key'] not in g or r['cot'] < g[r['key']]['cot']): g[r['key']] = r
dear = sorted(k for k, r in g.items() if r['cot'] >= 2 * rows[k]['cot'])          # airborne, but at twice the cost or more of the free search
good = g
err = {k: 100 * (r['speed'] / rows[k]['measured'] - 1) for k, r in good.items()}
free3 = {k: min((r for r in load('species') if r['key'] == k and r['seed'] <= 3 and r.get('cot')), key=lambda r: r['cot']) for k in err}   # the free search cut to the same number of broods
lo = min(x for v in S.values() for x in v['speed']); hi = max(x for v in S.values() for x in v['speed'])
out = dict(sensitivity=S, sensitivity_speed_range=[lo, hi], given_wingbeat=dict(flew=len(good), fell=sorted(set(rows) - set(good)), costly=dear, costly_ratio=[round(g[k]['cot'] / rows[k]['cot'], 1) for k in dear], median_abs_error_without_costly_pct=st.median(abs(e) for k, e in err.items() if k not in dear), median_abs_error_pct=st.median(map(abs, err.values())), free_error_three_broods_pct=st.median(abs(100 * (r['speed'] / rows[k]['measured'] - 1)) for k, r in free3.items()), free_error_same_species_pct=st.median(abs(rows[k]['error_pct']) for k in err), cheaper_than_free=sorted(k for k, r in good.items() if r['cot'] < .95 * rows[k]['cot']),
    species={k: dict(f=round(r['f'], 2), speed=round(r['speed'], 2), rel_cost=round(r['cot'] / rows[k]['cot'], 3), error_pct=round(err[k], 1)) for k, r in good.items()}))
json.dump(out, open(os.path.join(R, 'results/summary.json'), 'w'), indent=1); print(json.dumps({k: v for k, v in out.items() if k != 'given_wingbeat'})); w = out['given_wingbeat']; print({k: v for k, v in w.items() if k != 'species'}); [print(k, v) for k, v in w['species'].items()]
