#!/usr/bin/env python3
"""Compare what the learner found with the sealed airspeeds, by the measures fixed in PREREG.md.  python3 run/analyse.py"""
import glob, hashlib, json, math, os, re, statistics as st
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); P = lambda *a: os.path.join(R, *a)
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
pre = open(P('PREREG.md')).read(); assert sha(P('web/sim.js')) in pre and sha(P('data/measured_SEALED.json')) in pre, 'the simulator or the sealed data changed after the freeze'
G, RHO = 9.81, 1.225
birds = json.load(open(P('data/morphology.json'))); sealed = json.load(open(P('data/measured_SEALED.json')))
runs = [r for f in sorted(glob.glob(P('results/species.part*.json'))) for r in json.load(open(f))]
prof = [r for f in sorted(glob.glob(P('results/profile.part*.json'))) for r in json.load(open(f))]
if len(prof) < 100: print('wingbeat grid incomplete:', len(prof), 'of 100; skipped'); prof = []

def speed_of(rec):                                    # the sealed file's one airspeed field per species
    for k in ('airspeed_ms', 'speed_ms', 'airspeed_m_s', 've_ms'):
        if rec.get(k) is not None: return rec[k]
    raise KeyError(sorted(rec))
S = {r['key']: r for r in (sealed if isinstance(sealed, list) else sealed['species'])}
def slope(x, y):
    mx, my = st.mean(x), st.mean(y); return sum((a - mx) * (b - my) for a, b in zip(x, y)) / sum((a - mx) ** 2 for a in x)
def corr(x, y):
    mx, my = st.mean(x), st.mean(y); return sum((a - mx) * (b - my) for a, b in zip(x, y)) / math.sqrt(sum((a - mx) ** 2 for a in x) * sum((b - my) ** 2 for b in y))
rows = []
for b in birds:
    rr = [r for r in runs if r['key'] == b['key'] and r.get('cot') is not None]; best = min(rr, key=lambda r: r['cot']); near = [r for r in rr if r['cot'] <= best['cot'] * 1.05]
    m, sp, ar = b['mass_kg'], b['span_m'], b['area_m2']
    rows.append(dict(key=b['key'], latin=b['latin'], name=b['common'], passerine=best['passerine'], mass_kg=m, seeds=len(rr), learned=best['speed'], cot=best['cot'], f=best['f'], St=best['St'], power=best['power'],
        near=len(near), near_speed=[min(r['speed'] for r in near), max(r['speed'] for r in near)], near_f=[min(r['f'] for r in near), max(r['f'] for r in near)],
        measured=speed_of(S[b['key']]), load=math.sqrt(m * G / (RHO * ar)), pennycuick_f=m ** (3 / 8) * G ** .5 * sp ** (-23 / 24) * ar ** (-1 / 3) * RHO ** (-3 / 8)))
err = lambda pred: [100 * (p / r['measured'] - 1) for p, r in zip(pred, rows)]
med = lambda e: st.median(abs(x) for x in e)
def fit(shape):                                       # best multiplier for the median absolute percentage error
    ks = sorted(r['measured'] / s for s, r in zip(shape, rows)); return min((ks[0] + (ks[-1] - ks[0]) * i / 4000 for i in range(4001)), key=lambda k: med(err([k * s for s in shape])))
lm = [math.log(r['mass_kg']) for r in rows]; learned = [r['learned'] for r in rows]; measured = [r['measured'] for r in rows]; load = [r['load'] for r in rows]
k1, k2 = fit([1] * len(rows)), fit(load); e = err(learned)
for r, x in zip(rows, e): r['error_pct'] = x
raven = next(r for r in rows if r['latin'].startswith('Corvus corax'))
band = {}
for l in sorted({r['latin'] for r in prof}):
    fs = sorted({r['f'] for r in prof if r['latin'] == l}); best = {f: min((r for r in prof if r['latin'] == l and r['f'] == f and r.get('cot') is not None), key=lambda r: r['cot'], default=None) for f in fs}; lo = min(b['cot'] for b in best.values() if b)
    inside = [f for f in fs if best[f] and best[f]['cot'] <= lo * 1.05]; pf = next(r['pennycuick_f'] for r in rows if r['latin'].startswith(l))
    band[l] = dict(grid=[dict(f=f, cot=best[f] and best[f]['cot'], rel=best[f] and best[f]['cot'] / lo, speed=best[f] and best[f]['speed']) for f in fs], cheap_band=[min(inside), max(inside)], pennycuick_f=pf, inside=min(inside) <= pf <= max(inside))
out = dict(n=len(rows), raven=dict(learned=raven['learned'], measured=raven['measured'], error_pct=raven['error_pct'], f=raven['f'], power=raven['power'], near=raven['near'], near_f=raven['near_f'], near_speed=raven['near_speed']),
    median_abs_error_pct=med(e), mean_error_pct=st.mean(e), within10=sum(abs(x) <= 10 for x in e), within20=sum(abs(x) <= 20 for x in e), worst=max(rows, key=lambda r: abs(r['error_pct']))['name'], worst_pct=max(e, key=abs), crossing_kg=(lambda a, b, ma, mb, mx: math.exp(mx + (mb - ma) / (a - b)))(slope(lm, [math.log(x) for x in learned]), slope(lm, [math.log(x) for x in measured]), st.mean(math.log(x) for x in learned), st.mean(math.log(x) for x in measured), st.mean(lm)), slope_learned=slope(lm, [math.log(x) for x in learned]), slope_measured=slope(lm, [math.log(x) for x in measured]), log_corr=corr([math.log(x) for x in learned], [math.log(x) for x in measured]),
    rival_constant=dict(speed=k1, median_abs_error_pct=med(err([k1] * len(rows)))), rival_loading=dict(k=k2, median_abs_error_pct=med(err([k2 * s for s in load]))), learned_fitted=dict(k=fit(learned), median_abs_error_pct=med(err([fit(learned) * s for s in learned]))),
    wingbeat=band, species=rows)
if __name__ == '__main__':
    json.dump(out, open(P('results/comparison.json'), 'w'), indent=1); print(json.dumps({k: v for k, v in out.items() if k not in ('species', 'wingbeat')}, indent=1))
    if prof:
        free = [r for r in runs if r['key'] == 'corvus_corax']; grid = band['Corvus corax']['grid']; lo = min([r['cot'] for r in free] + [g['cot'] for g in grid]); over = lambda c: round(100 * (c / lo - 1), 2)
        json.dump(dict(speeds=[dict(latin=r['latin'], name=r['name'], mass=r['mass_kg'], learned=round(r['learned'], 2), measured=r['measured']) for r in rows],
            beats=dict(real=round(raven['pennycuick_f'], 2), fixed=[dict(f=g['f'], over=over(g['cot']), speed=round(g['speed'], 1)) for g in grid], free=[dict(f=round(r['f'], 2), over=over(r['cot']), speed=round(r['speed'], 1)) for r in free])), open(P('web/data.json'), 'w'))
    for r in sorted(rows, key=lambda r: r['mass_kg']): print(f"{r['name'][:24]:24s} {r['mass_kg']:7.3f} kg  learned {r['learned']:5.1f}  measured {r['measured']:5.1f}  {r['error_pct']:+5.0f}%  f {r['f']:4.1f} (near-best {r['near']}: {r['near_f'][0]:.1f}-{r['near_f'][1]:.1f})  P96 {r['pennycuick_f']:.1f}  St {r['St']:.2f}")
    for l, b in band.items(): print(l, b['cheap_band'], round(b['pennycuick_f'], 2), b['inside'], [(g['f'], g['rel'] and round(g['rel'], 3), g['speed'] and round(g['speed'], 1)) for g in b['grid']])
