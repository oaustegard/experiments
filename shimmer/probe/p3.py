import json
import time

import numpy as np
from lib import *

docs=load_docs()
texts,cdoc=build(docs,350)
lens=np.array([ntok(t) for t in texts])
print("chunks",len(texts),"tok pct",np.percentile(lens,[5,25,50,75,95,100]))
t=time.time(); X=M.encode_document(texts).tocsr(); print("encode s",time.time()-t)
nnz=np.diff(X.indptr); print("nnz/chunk pct",np.percentile(nnz,[5,25,50,75,95]), "mean",nnz.mean(), "nnz/token", nnz.sum()/lens.sum())
# own vs expansion postings
ids=[TOK.encode(t,add_special_tokens=False).ids for t in texts]
own=sum(len(set(i)) for i in ids); print("own distinct tokens/chunk",own/len(texts),"expansion share",1-own/X.nnz)
d=X.data; print("impact pct",np.percentile(d,[0,1,5,25,50,75,95,99,100]))
# uint8 quantisation: q = round(w/1.2*255)
k1=M.k1; mx=k1+1
q=np.rint(d/mx*255).astype(np.int32); print("zeroed by u8",(q==0).mean(), "u8 pct",np.percentile(q,[1,5,25,50,75,99]))
for thr in [1,2,4,8,13]:
    print(f"  prune q<{thr}: drops {(q<thr).mean():.3f} of postings; weight {thr*mx/255:.4f}")
np.save('q.npy',q)
import scipy.sparse as sp

sp.save_npz('X350.npz',X); json.dump({'texts':texts,'cdoc':cdoc.tolist()},open('chunks350.json','w'))
# token df distribution
Xc=X.tocsc(); df=np.diff(Xc.indptr); order=np.argsort(-df)
print("distinct dims used",(df>0).sum(),"of 30000")
toks=M.tokens; qw=M.query_weights
print("top df tokens:",[(toks[i],int(df[i]),round(float(qw[i]),3)) for i in order[:40]])
cum=np.cumsum(df[order])/df.sum(); print("share of postings in top 100/500/2000 dims",cum[99],cum[499],cum[1999])
print("qw pct",np.percentile(qw,[0,1,5,25,50,75,95,99,100]))
# postings held by low-query-weight dims
for thr in [0.02,0.05,0.1,0.2]:
    m_=qw<thr; print(f"  dims with qw<{thr}: {m_.sum()} dims, {df[m_].sum()/df.sum():.3f} of postings")
