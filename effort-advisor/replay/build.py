import json,ast,os,random,uuid,collections,sys
ROOT='/Users/austegard/Projects/effort-advisor'
SANDBOX=ROOT+'/replay/sandbox'
PROJ=os.path.expanduser('~/.claude/projects/-Users-austegard-Projects-effort-advisor-replay-sandbox')
KEEP={'user','assistant','attachment','system'}
def path(f): return f if f.startswith('/') else os.path.join(ROOT,f)
def load(f):
    out=[]
    for l in open(path(f)):
        try: out.append(json.loads(l))
        except Exception: pass
    return out
def chain(recs,turn_uuid):
    idx=next((i for i,x in enumerate(recs) if x.get('uuid')==turn_uuid),None)
    if idx is None: return None,None
    by={x['uuid']:x for x in recs[:idx] if x.get('uuid')}
    keep=set(); p=recs[idx].get('parentUuid')
    while p and p in by:
        keep.add(p); x=by[p]; p=x.get('parentUuid') or x.get('logicalParentUuid')
    return [x for x in recs[:idx] if x.get('uuid') in keep and x.get('type') in KEEP], recs[idx]
def prompt_of(rec):
    c=rec['message']['content']
    if isinstance(c,str): return c
    if any(b.get('type')!='text' for b in c): return None
    return '\n'.join(b['text'] for b in c)
def write_session(ch,sid,mode='full'):
    os.makedirs(PROJ,exist_ok=True)
    with open(f'{PROJ}/{sid}.jsonl','w') as f:
        for x in ch:
            x=dict(x); x['sessionId']=sid; x['cwd']=SANDBOX
            f.write(json.dumps(x)+'\n')
def select(n_target=40,seed=20261115):
    rows=[json.loads(l) for l in open(ROOT+'/data/turns.jsonl')]
    TRIV={'yes','go','thanks','ok','continue','y','do it','proceed'}
    cands=[]
    for x in rows:
        if x['kind']!='human': continue
        if int(x.get('n_tools') or 0)>2: continue
        if len(x.get('final_text') or '')<300: continue
        pr=(x.get('prompt') or '').strip()
        if len(pr)<12 or pr.lower().strip('.! ') in TRIV or pr.startswith('/') or pr.startswith('<'): continue
        models=x['models'] if isinstance(x['models'],dict) else ast.literal_eval(x['models'])
        effs=x['efforts'] if isinstance(x['efforts'],dict) else ast.literal_eval(x['efforts'])
        if not models or len(effs)!=1: continue
        m=max(models,key=models.get)
        if m not in('claude-opus-5-5','claude-fable-5-2','claude-sonnet-5-5'): continue
        e=next(iter(effs)); 
        if e not in('low','medium','high','xhigh'): continue
        x['_model']=m; x['_effort']=e; x['_stratum']={'low':'low','medium':'medium'}.get(e,'high')
        cands.append(x)
    rng=random.Random(seed); rng.shuffle(cands)
    cache={}
    per=collections.Counter(); chosen=[]
    quota={'low':n_target//3,'high':n_target//3}
    def try_add(x,maxper=3):
        if per[x['session']]>=maxper: return False
        f=x['file']
        if f not in cache: cache[f]=load(f)
        ch,rec=chain(cache[f],x['uuid'])
        if rec is None or not ch: return False
        p=prompt_of(rec)
        if not p or p.strip()[:40]!=x['prompt'].strip()[:40]: return False
        size=sum(len(json.dumps(r)) for r in ch)
        pass
        x['_ctx_bytes']=size; x['_nrec']=len(ch); x['_prompt_full']=p
        per[x['session']]+=1; chosen.append(x); return True
    for s in('low','high'):
        k=0
        for x in cands:
            if x['_stratum']==s and k<quota[s] and try_add(x): k+=1
    # low/high are scarce: allow up to 4 per session if short
    for x in cands:
        if len(chosen)>=n_target: break
        if x['_stratum']=='medium': try_add(x)
    return chosen,cands,cache
if __name__=='__main__':
    chosen,cands,cache=select()
    print(len(cands),collections.Counter(x['_stratum'] for x in cands))
    print(len(chosen),collections.Counter(x['_stratum'] for x in chosen),collections.Counter(x['_model'] for x in chosen))
    sel=[]
    for x in chosen:
        sid=str(uuid.UUID(int=random.Random(x['file']+x['uuid']).getrandbits(128),version=4))
        ch,rec=chain(cache[x['file']],x['uuid'])
        write_session(ch,sid)
        sel.append({k:x.get(k) for k in('id','file','uuid','session','idx','prompt','final_text','prev_final','next_prompt','source','n_tools','out_tokens','dur_s')}|{'model':x['_model'],'effort':x['_effort'],'stratum':x['_stratum'],'ctx_bytes':x['_ctx_bytes'],'nrec':x['_nrec'],'prompt_full':x['_prompt_full'],'sid':sid})
    json.dump(sel,open(ROOT+'/replay/selection.json','w'),indent=1)
    for s in sel: print(s['id'],s['stratum'],s['model'][7:],s['ctx_bytes'],s['n_tools'],repr(s['prompt'][:70]))
