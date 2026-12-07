import numpy as np
from lib import *
from model2vec import StaticModel
from p4 import QS, docs, metrics, pool, shim_scores, z

nd=len(docs)
# ---- artefact: who feeds 'refer' / 'definition'
C=M.embedding.tocsc(); toks=M.tokens
for w in ['refer','definition','two','second']:
    u=toks.index(w); s,e=C.indptr[u],C.indptr[u+1]
    print(w,'<-',[(toks[t],round(float(v),3)) for t,v in sorted(zip(C.indices[s:e],C.data[s:e]),key=lambda x:-x[1])[:14]])
colnnz=np.diff(C.indptr); print("column nnz pct",np.percentile(colnnz,[50,90,99,100]), "hub cols:",[(toks[i],int(colnnz[i])) for i in np.argsort(-colnnz)[:15]])
# ---- chunk size sweep
for T in [128,200,350,500,100000]:
    texts,cdoc=build(docs,T,'prefix')
    row=[f"T={T} chunks={len(texts)}"]
    for n,Q in QS.items():
        qs=[q['query'] for q in Q]; S,X=shim_scores(texts,qs)
        row.append(f"{n}: "+metrics(pool(S,cdoc,nd),Q))
    row.append(f"nnz={X.nnz}")
    print(' | '.join(row))
# ---- quantisation + pruning at T=350
texts,cdoc=build(docs,350,'prefix'); X=M.encode_document(texts).tocsr(); mx=M.k1+1
qw=M.query_weights
def run(Xq, qwq, label):
    out=[label]
    for n,Q in QS.items():
        qs=[q['query'] for q in Q]
        ids=[TOK.encode(s,add_special_tokens=False).ids for s in qs]
        rows=[];cols=[];vals=[]
        for i,a in enumerate(ids):
            u,c=np.unique(a,return_counts=True); rows+= [i]*len(u); cols+=list(u); vals+=list(np.sqrt(c)*qwq[u])
        Qm=csr_matrix((vals,(rows,cols)),shape=(len(qs),30000))
        S=np.asarray((Qm@Xq.T).todense(),dtype=np.float32)
        out.append(f"{n}: "+metrics(pool(S,cdoc,nd),Q))
    out.append(f"nnz={Xq.nnz}")
    print(' | '.join(out))
run(X,qw,"float32 baseline")
Xu=X.copy(); Xu.data=np.rint(X.data/mx*255); Xu.eliminate_zeros(); run(Xu,qw,"u8 linear impacts, float qw")
qmax=qw.max(); qw8=np.rint(qw/qmax*255); run(Xu,qw8,"u8 impacts + u8 linear qw")
qw8s=np.rint(np.sqrt(qw/qmax)*255)**2; run(Xu,qw8s,"u8 impacts + u8 sqrt-coded qw (=diag u8)")
qw16=np.rint(qw/qmax*65535); run(Xu,qw16,"u8 impacts + u16 qw")
X4=X.copy(); X4.data=np.rint(X.data/mx*15); X4.eliminate_zeros(); run(X4,qw,"4-bit impacts")
X6=X.copy(); X6.data=np.rint(X.data/mx*63); X6.eliminate_zeros(); run(X6,qw,"6-bit impacts")
for thr in [4,8,13,20,30]:
    Xp=Xu.copy(); Xp.data[Xp.data<thr]=0; Xp.eliminate_zeros(); run(Xp,qw8s,f"u8, prune impact<{thr}")
# drop dims with tiny qw
for qt in [0.02,0.05,0.1,0.2]:
    keep=(qw>=qt).astype(np.float32); Xp=Xu@csr_matrix((keep,(np.arange(30000),np.arange(30000)))); Xp=Xp.tocsr(); Xp.eliminate_zeros(); run(Xp,qw8s,f"u8, drop dims qw<{qt}")
# top-k impacts per chunk
for k in [128,200,256]:
    Xp=Xu.tolil(copy=True).tocsr(); 
    data=Xp.data; ip=Xp.indptr
    for r in range(Xp.shape[0]):
        seg=data[ip[r]:ip[r+1]]
        if len(seg)>k:
            th=np.partition(seg,-k)[-k]; seg[seg<th]=0
    Xp.eliminate_zeros(); run(Xp,qw8s,f"u8, top-{k} impacts per chunk")
# own-tokens only (no expansion) = how much does expansion buy
ids=[TOK.encode(t,add_special_tokens=False).ids for t in texts]
r=np.concatenate([[i]*len(set(a)) for i,a in enumerate(ids)]); c=np.concatenate([list(set(a)) for a in ids])
mask=csr_matrix((np.ones(len(r)),(r,c)),shape=X.shape)
Xo=X.multiply(mask).tocsr(); run(Xo,qw,"literal-token dims only (expansion postings removed)")
# ---- static dense leg: blink-8M
b=StaticModel.from_pretrained("minishlab/blink-8M", force_download=False)
D=b.encode(texts); D/=np.linalg.norm(D,axis=1,keepdims=True)+1e-9
for n,Q in QS.items():
    qs=[q['query'] for q in Q]; Qd=b.encode(qs); Qd/=np.linalg.norm(Qd,axis=1,keepdims=True)+1e-9
    Sd=Qd@D.T; S,_=shim_scores(texts,qs,X)
    print(f"[{n}] blink dense:",metrics(pool(Sd,cdoc,nd)+2,Q))
    for lam in [0.5,1,2]:
        print(f"   z(shim)+{lam}*z(blink):",metrics(pool(z(S)+lam*z(Sd),cdoc,nd)+50,Q))
