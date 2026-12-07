import logging

import numpy as np

logging.disable(logging.WARNING)
from lib import *
from model2vec import StaticModel
from p4 import QS, did, docs, pool
from p6 import NQ
from scipy.sparse import csr_matrix

nd=len(docs); texts,cdoc=build(docs,350,'prefix'); titles=[d['title'] for d in docs]
allQ={'free':QS['free'],'hard':QS['hard'],'nav':NQ}
b=StaticModel.from_pretrained("minishlab/blink-8M", force_download=False)
E=np.asarray(b.embedding,dtype=np.float32); norms=np.linalg.norm(E,axis=1); U=E/norms[:,None]; ns=np.median(norms)
K=40; top_idx=np.zeros((30000,K),dtype=np.int32); top_sim=np.zeros((30000,K),dtype=np.float32)
for a in range(0,30000,2000):
    Sb_=U[a:a+2000]@U.T; Sb_[np.arange(Sb_.shape[0]),np.arange(a,a+Sb_.shape[0])]=-1
    ti=np.argpartition(Sb_,-K,axis=1)[:,-K:]; ts=np.take_along_axis(Sb_,ti,1); o=np.argsort(-ts,1)
    top_idx[a:a+2000]=np.take_along_axis(ti,o,1); top_sim[a:a+2000]=np.take_along_axis(ts,o,1)
def codebook(n_nb=15,min_sim=0.4,nw=1.0):
    d=norms/ns; r=[np.arange(30000)]; c=[np.arange(30000)]; v=[d]
    m=(top_sim[:,:n_nb]>=min_sim)
    rr=np.repeat(np.arange(30000),n_nb).reshape(30000,n_nb)[m]; cc=top_idx[:,:n_nb][m]
    vv=nw*((top_sim[:,:n_nb]-min_sim)/(1-min_sim))[m]*d[rr]
    return csr_matrix((np.concatenate([d,vv]),(np.concatenate([r[0],rr]),np.concatenate([c[0],cc]))),shape=(30000,30000),dtype=np.float32)
C0=M.embedding; C1=codebook()
diff=abs(C0-C1); print("reconstruction: nnz stock %d rebuilt %d, max |diff| %.2e"%(C0.nnz,C1.nnz,diff.max()))
def mrr(Sc,Q):
    rr=0
    for i,q in enumerate(Q):
        t=did[q['chunk_id'].rsplit('#',1)[0]]; s=Sc[i]; r=1+int((s>s[t]).sum()); rr+= 1/r if (r<=10 and s[t]>0) else 0
    return rr/len(Q)
def run(C):
    M.embedding=C
    X=M.encode_document(texts+titles).tocsr(); Xb=X[:len(texts)]; Xt=X[len(texts):]
    out=[]
    for n,Q in allQ.items():
        Qm=M.encode_query([q['query'] for q in Q]); Sb=np.asarray((Qm@Xb.T).todense()); St=np.asarray((Qm@Xt.T).todense())
        out.append(mrr(np.maximum(pool(Sb,cdoc,nd),St),Q))
    return out,X.nnz/X.shape[0]

def run_budget(C, budget=310):
    M.embedding=C; mx=M.k1+1
    X=M.encode_document(texts+titles).tocsr(); q=np.rint(X.data/mx*255)
    # raise the impact floor until postings/chunk <= budget
    thr=16
    while (q>=thr).sum()/X.shape[0]>budget and thr<120: thr+=2
    X.data=np.where(q>=thr,q,0); X.eliminate_zeros(); Xb=X[:len(texts)]; Xt=X[len(texts):]
    out=[]
    for n,Q in allQ.items():
        Qm=M.encode_query([q_['query'] for q_ in Q]); Sb=np.asarray((Qm@Xb.T).todense()); St=np.asarray((Qm@Xt.T).todense())
        out.append(mrr(np.maximum(pool(Sb,cdoc,nd),St),Q))
    return out,X.nnz/X.shape[0],thr

from scipy.sparse import diags


def hygiene(C, row_cut):
    d=C.diagonal(); keeprow=(d**2>=row_cut).astype(np.float32)
    off=C-diags(d); off=diags(keeprow)@off
    return (off+diags(d)).tocsr()
def run2(C, dim_cut, budget, floor0=16):
    M.embedding=C; mx=M.k1+1; qwv=M.query_weights
    X=M.encode_document(texts+titles).tocsr()
    X=(X@diags((qwv>=dim_cut).astype(np.float32))).tocsr(); X.eliminate_zeros()
    q=np.rint(X.data/mx*255); thr=floor0
    while (q>=thr).sum()/X.shape[0]>budget and thr<140: thr+=2
    X.data=np.where(q>=thr,q,0); X.eliminate_zeros(); Xb=X[:len(texts)]; Xt=X[len(texts):]
    out=[]
    for n,Q in allQ.items():
        Qm=M.encode_query([q_['query'] for q_ in Q]); Sb=np.asarray((Qm@Xb.T).todense()); St=np.asarray((Qm@Xt.T).todense())
        out.append(mrr(np.maximum(pool(Sb,cdoc,nd),St),Q))
    df=np.diff(X.tocsc().indptr); top=np.argsort(-df)[:6]
    return out,X.nnz/X.shape[0],thr,[(M.tokens[t],round(df[t]/X.shape[0],2)) for t in top]
print("codebook | row_cut(no expansion for rows with qw<) | dim_cut | budget -> free hard nav | postings/chunk | floor | largest lists")
for cfg,rc,dc,B in [((15,0.4,1.0),0,0.05,400),((15,0.4,1.0),0.1,0.05,400),((15,0.4,1.0),0.1,0.1,400),((15,0.4,1.0),0.25,0.1,400),
                    ((40,0.25,1.0),0,0.05,300),((40,0.25,1.0),0.1,0.1,300),((40,0.25,1.0),0.25,0.1,300),((40,0.2,1.0),0.1,0.1,300),((40,0.2,1.0),0.25,0.1,300),((40,0.2,1.0),0.25,0.1,220)]:
    C=hygiene(codebook(*cfg),rc) if rc>0 else codebook(*cfg)
    r,nz,thr,top=run2(C,dc,B); print(cfg,rc,dc,B,"-> %.3f %.3f %.3f | %.0f | %d |"%(*r,nz,thr),top)
