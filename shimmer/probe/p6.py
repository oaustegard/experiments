import random
import re

import numpy as np
from lib import *
from model2vec import StaticModel
from p4 import QS, bm25_scores, docs, metrics, pool, shim_scores, z

nd=len(docs)
texts,cdoc=build(docs,350,'prefix'); X=M.encode_document(texts).tocsr()
texts_n,_=build(docs,350,'none'); Xn=M.encode_document(texts_n).tocsr()
b=StaticModel.from_pretrained("minishlab/blink-8M", force_download=False)
D=b.encode(texts); D/=np.linalg.norm(D,axis=1,keepdims=True)+1e-9
print("== static dense leg (blink-8M 256d mean-pool)")
for n,Q in QS.items():
    qs=[q['query'] for q in Q]; Qd=b.encode(qs); Qd/=np.linalg.norm(Qd,axis=1,keepdims=True)+1e-9
    Sd=Qd@D.T; S,_=shim_scores(texts,qs,X)
    print(f"[{n}] shimmer:",metrics(pool(S,cdoc,nd),Q)," blink dense:",metrics(pool(Sd,cdoc,nd)+2,Q))
    for lam in [0.25,0.5,1,2]:
        print(f"   z(shim)+{lam}*z(blink):",metrics(pool(z(S)+lam*z(Sd),cdoc,nd)+50,Q))
print("== pooling variants (shimmer, +ctx)")
def pools(S):
    out={}
    order=np.argsort(cdoc,kind='stable'); 
    mx=pool(S,cdoc,nd); out['max']=mx
    sm=pool(S,cdoc,nd,'sum'); cnt=np.bincount(cdoc,minlength=nd); 
    # top2/top3
    top=np.zeros((3,S.shape[0],nd),dtype=np.float32)
    for dix in range(nd):
        cols=np.where(cdoc==dix)[0]
        if len(cols)==0: continue
        s=-np.sort(-S[:,cols],axis=1)[:,:3]
        top[:s.shape[1],:,dix]=s.T
    out['max+0.3*2nd']=top[0]+0.3*top[1]
    out['max+0.5*2nd+0.25*3rd']=top[0]+0.5*top[1]+0.25*top[2]
    out['sum/sqrt(n)']=sm/np.sqrt(np.maximum(cnt,1))
    return out
for n,Q in QS.items():
    qs=[q['query'] for q in Q]; S,_=shim_scores(texts,qs,X)
    for k,v in pools(S).items(): print(f"[{n}] {k:24s}",metrics(v,Q))
print("== navigational pseudo-queries: 2-3 content words sampled from the title")
random.seed(0); STOP=set(["a", "an", "the", "of", "and", "or", "to", "in", "on", "for", "with", "is", "are", "was", "be", "by", "at", "from", "as", "it", "this", "that", "how", "why", "what", "when", "your", "my", "our", "its", "not", "no", "vs", "into", "over", "under"])
NQ=[]
for i,d in enumerate(docs):
    ws=[w for w in re.findall(r"[A-Za-z0-9][A-Za-z0-9\-']+",d['title']) if w.lower() not in STOP]
    if len(ws)>=3: NQ.append({'chunk_id':d['id']+'#t','query':' '.join(random.sample(ws,min(3,len(ws))))})
print(len(NQ), NQ[:4])
qs=[q['query'] for q in NQ]
S,_=shim_scores(texts,qs,X); Sn,_=shim_scores(texts_n,qs,Xn)
tt=[d['title'] for d in docs]; St,_=shim_scores(tt,qs)
hh=[d['title']+'. '+'. '.join(dict.fromkeys(hp for hp,_ in d['sections'] if hp)) for d in docs]; Sh,_=shim_scores(hh,qs)
B=bm25_scores(texts,qs)
print("  body noctx max-pool            :",metrics(pool(Sn,cdoc,nd),NQ))
print("  body +ctx prefix max-pool      :",metrics(pool(S,cdoc,nd),NQ))
print("  bm25 +ctx                      :",metrics(pool(B,cdoc,nd),NQ))
print("  max(body+ctx, title chunk)     :",metrics(np.maximum(pool(S,cdoc,nd),St),NQ))
print("  max(body+ctx, title+headings)  :",metrics(np.maximum(pool(S,cdoc,nd),Sh),NQ))
for w in [0.1,0.25,0.5]:
    print(f"  body+ctx + {w}*title            :",metrics(pool(S,cdoc,nd)+w*St,NQ), "| noctx+w*title:",metrics(pool(Sn,cdoc,nd)+w*St,NQ))
# and the same arms on passage queries for harm check
for n,Q in QS.items():
    q2=[q['query'] for q in Q]; S2,_=shim_scores(texts,q2,X); St2,_=shim_scores(tt,q2); Sh2,_=shim_scores(hh,q2)
    print(f"[{n}] harm check: ctx {metrics(pool(S2,cdoc,nd),Q)} | max(body,title) {metrics(np.maximum(pool(S2,cdoc,nd),St2),Q)} | max(body,title+headings) {metrics(np.maximum(pool(S2,cdoc,nd),Sh2),Q)} | +0.1*title {metrics(pool(S2,cdoc,nd)+0.1*St2,Q)}")
