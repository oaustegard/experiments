import numpy as np
from model2vec import StaticModel
from model2vec.sparse import SparseStaticModel

m = SparseStaticModel.from_pretrained("minishlab/shimmer", force_download=False)
b = StaticModel.from_pretrained("minishlab/blink-8M", force_download=False)
E = np.asarray(b.embedding, dtype=np.float32); norms=np.linalg.norm(E,axis=1); U = E/norms[:,None]
C = m.embedding; toks=m.tokens
S = U@U.T  # 30000x30000 float32 = 3.6GB
np.fill_diagonal(S, -1)
print("sim computed")
# for each row, count sims>=0.4, compare to shimmer row nnz-1
cnt = (S>=0.4).sum(1)
nnz = np.diff(C.indptr)-1
print("rows where count(sim>=0.4) capped 15 == shimmer offdiag nnz:", (np.minimum(cnt,15)==nnz).mean())
print("cnt pct", np.percentile(cnt,[50,90,99,100]), "nnz pct", np.percentile(nnz,[50,90,99,100]))
# support match + value fit
rng=np.random.default_rng(0)
rows = rng.choice(30000, 3000, replace=False)
match=0; tot=0; xs=[];ys=[];nt=[];nu=[]
for t in rows:
    s,e = C.indptr[t],C.indptr[t+1]
    idx=C.indices[s:e]; val=C.data[s:e]
    off = idx!=t
    top = np.argsort(-S[t])[:15]; top = top[S[t,top]>=0.4]
    match += len(set(top)&set(idx[off])); tot += max(len(top), off.sum())
    for u,v in zip(idx[off],val[off]):
        xs.append(S[t,u]); ys.append(v); nt.append(norms[t]); nu.append(norms[u])
print("support jaccard-ish", match/tot)
xs=np.array(xs);ys=np.array(ys);nt=np.array(nt);nu=np.array(nu)
ns=1254.419921875
print("min sim among shimmer offdiag", xs.min(), np.percentile(xs,[1,50,99]))
for name,pred in [("sim*nt/ns",xs*nt/ns),("sim*nu/ns",xs*nu/ns),("(sim-0.4)*nt/ns",(xs-0.4)*nt/ns),("(sim-0.4)*nu/ns",(xs-0.4)*nu/ns),("(sim-.4)/.6*nt/ns",(xs-0.4)/0.6*nt/ns),("(sim-.4)/.6*nu/ns",(xs-0.4)/0.6*nu/ns), ("sim*sqrt(nt*nu)/ns", xs*np.sqrt(nt*nu)/ns), ("dot/ns^2", xs*nt*nu/ns**2)]:
    r = ys/np.maximum(pred,1e-9)
    print(f"{name:22s} corr {np.corrcoef(pred,ys)[0,1]:.5f} ratio pct {np.percentile(r,[1,25,50,75,99]).round(4)}")
np.savez("fit.npz", xs=xs,ys=ys,nt=nt,nu=nu)
for w in ["search","memory","python","raven"]:
    t=toks.index(w); s,e=C.indptr[t],C.indptr[t+1]
    print(w, [(toks[u], round(float(v),3), round(float(S[t,u]),3), round(float(norms[u]/ns),3)) for u,v in zip(C.indices[s:e],C.data[s:e])])
    top=np.argsort(-S[t])[:8]; print("   blink top", [(toks[u], round(float(S[t,u]),3)) for u in top])
