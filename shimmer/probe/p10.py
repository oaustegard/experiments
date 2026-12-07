import collections

import numpy as np
from lib import *
from p9 import A, C, cand_df, cand_head, docs, nd, qw

A=np.array(A); nL=len(C)
# --- labelness features
dfb=np.array([cand_df[c] for c in C]); dfh=np.array([cand_head[c] for c in C])
head_ratio=dfh/dfb
nz=(A>0.05)
mean_all=A.mean(1); top=np.sort(A,axis=1)[:,-max(3,nd//50):].mean(1)
burst=top/(np.nanmedian(np.where(nz,A,np.nan),axis=1)+1e-6)   # top-2% mean over median nonzero
def nfrag(w): return len(TOK.encode(w,add_special_tokens=False).ids)
multi=np.array([len(c.split())>1 for c in C]); frag=np.array([(len(c.split())==1 and nfrag(c)>1) for c in C])
for w in ['actually','works','uses','write','bit','bluesky','haiku','embedding','agent','memories','wgsl','muninn','quantization','search','browser','training','problem','open','static site','tree-sitter']:
    if w in C:
        i=C.index(w); print(f"  {w:14s} df={dfb[i]:3d} head_ratio={head_ratio[i]:.2f} burst={burst[i]:.2f} qw={[round(float(qw[t]),2) for t in TOK.encode(w,add_special_tokens=False).ids]} frag={frag[i]}")
labelness=np.log(1+burst)*np.sqrt(head_ratio)*(1+1.0*multi+1.0*frag)
order=np.argsort(-labelness)
print("top labelness:",[C[i] for i in order[:50]])
print("bottom labelness:",[C[i] for i in order[-40:]])
good=labelness>=np.quantile(labelness,0.5)
# --- assignment: lift + per-doc top-8
lift=A/(mean_all[:,None]+1e-3)
score=A*np.log1p(lift)
B=(A>=0.30)&(lift>=2.5)&good[:,None]
rank=np.argsort(np.argsort(-np.where(B,score,-1),axis=0),axis=0)
B&=rank<8
dfL=B.sum(1); print("labels alive (>=3 docs):",(dfL>=3).sum(),"| docs with >=1:",(B.sum(0)>0).mean(),"| labels/doc pct",np.percentile(B.sum(0),[10,50,90]))
keep=np.where((dfL>=3)&(dfL<=0.25*nd))[0]
def greedy(idx,K):
    cover=np.zeros(nd); chosen=[]; w=(score*B)[idx].copy()*labelness[idx,None]
    for _ in range(K):
        gain=(w*(0.5**cover)[None,:]).sum(1); j=int(np.argmax(gain))
        if gain[j]<=0: break
        chosen.append(idx[j]); cover+=B[idx[j]]
        inter=(B[idx]&B[idx[j]]).sum(1); jac=inter/np.maximum((B[idx]|B[idx[j]]).sum(1),1); w[jac>0.5]=0; w[j]=0
    return chosen
sel=greedy(keep,200)
print("selected",len(sel),"first 70:",[(C[i],int(dfL[i])) for i in sel[:70]])
for K in [8,16,32,64,128,len(sel)]:
    sub=B[sel[:K]]; print(f"  prefix {K}: covered {(sub.sum(0)>0).mean():.2f}, labels/doc {sub.sum(0).mean():.2f}")
par=[i for i in sel if dfL[i]>=0.04*nd][:16]; tree=collections.defaultdict(list); orphan=[]
for c in sel:
    if c in par: continue
    best=max(par,key=lambda p:(B[c]&B[p]).sum()/max(B[c].sum(),1)); sub=(B[c]&B[best]).sum()/max(B[c].sum(),1)
    (tree[best] if sub>=0.5 else orphan).append(C[c])
for p in par: print(f"[{C[p]} {int(dfL[p])}] ->",tree[p][:12])
print("orphans",len(orphan),orphan[:50])
for k in [0,40,120,200,260,300]:
    top=np.argsort(-(score*B)[sel,k])[:8]; print(docs[k]['id'][:48],'::',[C[sel[i]] for i in top if B[sel[i],k]])
