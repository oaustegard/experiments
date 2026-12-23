import json,glob,os,re,sys
S=os.path.dirname(os.path.abspath(__file__))+'/'
if sys.argv[1]=='docs':
    o=[]
    for t in sorted(glob.glob(S+'runs/*/h*/t.jsonl')):
        r=os.path.dirname(t); sp,task,rep=os.path.basename(r).split('-'); f=r+'/work/doc.tlo'
        if os.path.exists(f): o.append(dict(id=r[len(S+'runs/'):],split=sp[1:],task=task,doc=open(f).read()))
    json.dump(o,open(S+'docs.json','w')); print(len(o),'documents')
else:
    G={r['id']:r['problems'] for r in json.load(open(S+'graded.json'))}; tab={}; tot=0
    for t in sorted(glob.glob(S+'runs/*/h*/t.jsonl')):
        r=os.path.dirname(t); i=r[len(S+'runs/'):]; arm,x=i.split('/'); sp,task,rep=x.split('-'); P=G.get(i,['no doc.tlo written']); cost=0; load=ref=False; leak=0; dur=0; model=''
        for l in open(t):
            if not l.startswith('{'): continue
            e=json.loads(l)
            if e.get('type')=='result': cost=e['total_cost_usd']; dur=e['duration_ms']/1000; model=','.join(e.get('modelUsage',{}))
            if e.get('type')=='assistant':
                for c in e['message']['content']:
                    if c.get('type')=='tool_use':
                        s=json.dumps(c['input']); load|=c['input'].get('skill') in ('tinyoffice','writing-tinyoffice-documents') or 'skills/tinyoffice' in s or 'skills/writing-tinyoffice' in s; ref|='references' in s; leak|=bool(re.search('making-tinyoffice|hard.json|/tmp/jail',s))
        tot+=cost; a=tab.setdefault((arm,sp),[0,0,0,0,0,set()]); a[0]+=not P; a[1]+=1; a[2]+=load; a[3]+=cost; a[4]+=dur; a[5].add(model)
        if len(sys.argv)<3 or sys.argv[2] in arm: print(arm,sp,task,rep,'PASS' if not P else 'FAIL',f'load={load} ref={ref} ${cost:.3f} {dur:.0f}s'+(' LEAK' if leak else '')); [print('     -',p[:210]) for p in P[:4]]
    print(); [print(k,f'{v[0]}/{v[1]} loaded {v[2]} avg ${v[3]/v[1]:.4f} {v[4]/v[1]:.0f}s',v[5]) for k,v in tab.items()]; print('total $',round(tot,3))
