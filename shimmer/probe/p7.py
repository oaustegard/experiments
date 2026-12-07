import collections
import re

import numpy as np
from lib import *
from p4 import QS, docs, metrics, pool
from p6 import NQ

nd=len(docs)
texts,cdoc=build(docs,350,'prefix')
titles=[d['title'] for d in docs]
# ---- word-level tokenisation: group pieces by word
def words_of(text):
    e=TOK.encode(text,add_special_tokens=False)
    out=[]; cur=None
    for tid,wid,(a,b) in zip(e.ids,e.word_ids,e.offsets):
        if wid!=cur: out.append([text[a:b].lower(),[tid]]); cur=wid
        else: out[-1][0]+=text[a:b].lower(); out[-1][1].append(tid)
    return out
W=[words_of(t) for t in texts]
frag=collections.Counter(); fdf=collections.Counter(); tot=0; fragocc=0
for ws in W:
    seen=set()
    for w,ids in ws:
        tot+=1
        if len(ids)>1:
            fragocc+=1; frag[w]+=1
            if w not in seen: fdf[w]+=1; seen.add(w)
print("word occurrences",tot,"fragmented share",round(fragocc/tot,4),"distinct fragmented words",len(frag))
al=[(w,c,fdf[w]) for w,c in frag.most_common(400) if re.fullmatch(r"[a-z][a-z0-9]+",w)]
print("top fragmented alpha words (word, tf, df):",al[:70])
for w in ['bluesky','muninn','remex','sparseup','atproto','wgsl','webgpu','bsky','model2vec','shimmer','pagefind','bm25','wordpiece','turso','ccotw','claude','anthropic','haiku','jev','noul','embeddings','tokenizer','austegard']:
    ids=TOK.encode(w,add_special_tokens=False).ids; print(f"  {w:10s} -> {[M.tokens[i] for i in ids]}  qw={[round(float(M.query_weights[i]),2) for i in ids]} tf={frag.get(w,0)} df={fdf.get(w,0)}")
# ---- vocabulary extension: diag-only rows
qw=M.query_weights; diag=M._diagonal; C=M.embedding
N=len(texts)
# idf->diag regression on in-vocab single-piece words
dfv=collections.Counter()
for ws in W:
    for t in {ids[0] for w,ids in ws if len(ids)==1}: dfv[t]+=1
ts=np.array([t for t,c in dfv.items() if c>=2]); idf=np.log(N/np.array([dfv[t] for t in ts]))
A=np.vstack([idf,np.ones_like(idf)]).T; coef=np.linalg.lstsq(A,diag[ts],rcond=None)[0]
print("diag ~ %.3f*idf + %.3f ; corr %.3f"%(coef[0],coef[1],np.corrcoef(idf,diag[ts])[0,1]))
def run(K, mode, diag_rule, min_df=3, alpha_only=True, label=''):
    cand=[w for w,c in fdf.most_common() if c>=min_df and (re.fullmatch(r"[a-z][a-z0-9]{2,}",w) if alpha_only else True)][:K]
    new={w:30000+i for i,w in enumerate(cand)}; V=30000+len(cand)
    nd_=np.zeros(len(cand),dtype=np.float32)
    for w,i in new.items():
        if diag_rule=='const1': nd_[i-30000]=1.0
        elif diag_rule=='idf': nd_[i-30000]=np.clip(coef[0]*np.log(N/fdf[w])+coef[1],0.5,1.6)
        elif diag_rule=='p75': nd_[i-30000]=1.14
        elif diag_rule=='maxpiece': nd_[i-30000]=max(diag[j] for j in TOK.encode(w,add_special_tokens=False).ids)
    from scipy.sparse import bmat, csr_matrix, diags
    C2=bmat([[C,None],[None,diags(nd_)]],format='csr'); diag2=np.concatenate([diag,nd_])
    def bag(wss):
        r=[];c=[]
        for i,ws in enumerate(wss):
            for w,ids in ws:
                if w in new:
                    r.append(i); c.append(new[w])
                    if mode=='add': r+= [i]*len(ids); c+=ids
                else: r+=[i]*len(ids); c+=ids
        return csr_matrix((np.ones(len(r),dtype=np.float32),(r,c)),shape=(len(wss),V))
    def enc_doc(wss):
        b=bag(wss); L=np.asarray(b@diag2).ravel(); ln=np.maximum(L,1)**-M.length_exponent
        p=csr_matrix(b@C2); p.data=p.data**0.7*np.repeat(ln,np.diff(p.indptr)); p.data=p.data*(M.k1+1)/(p.data+M.k1); return p
    def enc_q(wss):
        b=bag(wss); b.sum_duplicates(); b.data=np.sqrt(b.data)*(diag2**2)[b.indices]; return b
    Xd=enc_doc(W); Xt=enc_doc([words_of(t) for t in titles])
    out=[]
    for n,Q in list(QS.items())+[('nav',NQ)]:
        Qm=enc_q([words_of(q['query']) for q in Q]); S=np.asarray((Qm@Xd.T).todense()); St=np.asarray((Qm@Xt.T).todense())
        hit=sum(any(w in new for w,_ in words_of(q['query'])) for q in Q)
        out.append(f"{n}: {metrics(np.maximum(pool(S,cdoc,nd),St),Q)} (q w/ new tok {hit})")
    print(f"K={len(cand):5d} {mode:7s} diag={diag_rule:8s} {label}| "+" | ".join(out))
run(0,'replace','const1',label='BASE ')
for K in [200,1000,5000]:
    for mode in ['replace','add']:
        for rule in ['const1','idf','maxpiece']:
            run(K,mode,rule)
run(5000,'replace','idf',min_df=2,alpha_only=False,label='anyword ')
run(100000,'replace','idf',min_df=2,alpha_only=False,label='anyword ')
