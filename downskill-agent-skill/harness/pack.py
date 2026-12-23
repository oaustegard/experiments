# pack.py ARM SRC_SKILL OUTDIR : practice attempts + skill + method for the down-skilling editor (practice tasks only)
import json,os,sys,shutil,glob
S=os.path.dirname(os.path.abspath(__file__))+'/'; arm,src,out=sys.argv[1:]
G={r['id']:r['problems'] for r in json.load(open(S+'graded.json'))}
shutil.rmtree(out,ignore_errors=True); os.makedirs(out)
shutil.copytree(src,out+'/skill'); shutil.copytree(os.environ['TLO_SOURCE_DIR'],out+'/source',symlinks=True)
shutil.copytree(os.environ['DOWN_SKILLING_DIR'],out+'/method')
for r in sorted(glob.glob(f'{S}runs/{arm}/htrain-*')):
    _,task,n=os.path.basename(r).split('-'); d=f'{out}/attempts/{task}-{n}'; os.makedirs(d)
    open(d+'/prompt.txt','w').write(json.load(open(f'{S}tasks/htrain/{task}.json'))['prompt'])
    f=r+'/work/doc.tlo'; 
    if os.path.exists(f): shutil.copy(f,d)
    P=G.get(f'{arm}/{os.path.basename(r)}',['no doc.tlo written']); open(d+'/problems.txt','w').write('\n'.join(P) or 'OK')
    log=[]
    for l in open(r+'/t.jsonl'):
        if not l.startswith('{'): continue
        e=json.loads(l)
        if e.get('type')=='assistant':
            for c in e['message']['content']:
                if c['type']=='text': log.append('SAYS: '+c['text'])
                if c['type']=='tool_use': log.append(f"USES {c['name']}: "+json.dumps(c['input'])[:1500])
    open(d+'/run.md','w').write('\n\n'.join(log))
    print(task,n,'OK' if not P else P[0][:120])
