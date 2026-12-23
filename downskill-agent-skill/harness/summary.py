"""summary.py OUTDIR : scores.json (passes, cost and time per arm) and runs.jsonl (every graded document) from runs/ and graded.json."""
import glob, json, os, sys
S = os.path.dirname(os.path.abspath(__file__)) + '/'; out = sys.argv[1]
ARMS = {'none': 'no_skill', 'Sskill': 'sonnet_written', 'Hskill': 'haiku_written', 'downS': 'sonnet_written_downskilled',
        'downH': 'haiku_written_downskilled', 'final': 'sonnet_written_downskilled_hand_edited'}
USERS = {'haikuhigh': 'haiku_high', 'haikuxhigh': 'haiku_xhigh', 'sonnetlow': 'sonnet_low'}
graded = {r['id']: r['problems'] for r in json.load(open(S + 'graded.json'))}
tab, rows = {}, []
for t in sorted(glob.glob(S + 'runs/*_*/h*/t.jsonl')):
    r = os.path.dirname(t); arm, x = r[len(S + 'runs/'):].split('/'); skill, user = arm.split('_')
    if skill not in ARMS: continue
    split, task, n = x.split('-'); f = r + '/work/doc.tlo'
    res = [json.loads(l) for l in open(t) if '"type":"result"' in l]
    cost, sec = (res[-1]['total_cost_usd'], res[-1]['duration_ms'] / 1000) if res else (None, None)
    problems = graded.get(f'{arm}/{x}', ['no doc.tlo written'])
    where = 'held_out' if split == 'htest' else 'practice'
    rows.append(dict(skill=ARMS[skill], user=USERS[user], split=where, task=task, run=int(n), passed=not problems, problems=problems,
                     cost_usd=cost, seconds=sec, doc=open(f).read() if os.path.exists(f) else None))
    tab.setdefault(ARMS[skill], {}).setdefault(USERS[user], {}).setdefault(where, []).append(rows[-1])
for a in tab.values():
    for u in a.values():
        for w, v in u.items():
            c = [x['cost_usd'] for x in v if x['cost_usd']]; s = [x['seconds'] for x in v if x['seconds']]
            u[w] = dict(passed=f"{sum(x['passed'] for x in v)}/{len(v)}", cost_per_run_usd=round(sum(c) / len(c), 4), seconds_per_run=round(sum(s) / len(s)))
json.dump(tab, open(out + '/scores.json', 'w'), indent=1)
open(out + '/runs.jsonl', 'w').write('\n'.join(json.dumps(r, ensure_ascii=False) for r in rows) + '\n')
print(json.dumps(tab, indent=1))
