import numpy as np
from lib import *
from model2vec import StaticModel

docs=load_docs(); texts,cdoc=build(docs,350,'none')
b=StaticModel.from_pretrained("minishlab/blink-8M", force_download=False)
E=np.asarray(b.embedding,dtype=np.float32); norms=np.linalg.norm(E,axis=1); U=E/norms[:,None]
qw=M.query_weights; C=M.embedding
# context sums: window +-8 tokens, context vectors = raw E rows (norm carries informativeness), skip the target itself
W=8; ctx=np.zeros((30000,256),dtype=np.float64); cnt=np.zeros(30000)
for t in texts:
    ids=np.array(TOK.encode(t,add_special_tokens=False).ids)
    if len(ids)<3: continue
    V=E[ids]; cs=np.vstack([np.zeros((1,256)),np.cumsum(V,axis=0)])
    n=len(ids); lo=np.maximum(np.arange(n)-W,0); hi=np.minimum(np.arange(n)+W+1,n)
    s=cs[hi]-cs[lo]-V
    np.add.at(ctx,ids,s); np.add.at(cnt,ids,1)
ok=np.where((cnt>=20)&(qw>=0.3))[0]; print("tokens with >=20 occurrences & qw>=0.3:",len(ok))
Xc=ctx[ok]/cnt[ok,None]; Xc/=np.linalg.norm(Xc,axis=1,keepdims=True)
rng=np.random.default_rng(0); perm=rng.permutation(len(ok)); te=perm[:400]; tr=perm[400:]
# ridge: context direction -> unit vector
lam=1.0; A=np.linalg.solve(Xc[tr].T@Xc[tr]+lam*np.eye(256), Xc[tr].T@U[ok[tr]])
P=Xc[te]@A; P/=np.linalg.norm(P,axis=1,keepdims=True)
cos=(P*U[ok[te]]).sum(1); print("held-out cosine(induced,true): mean %.3f median %.3f"%(cos.mean(),np.median(cos)))
# neighbour recovery under Shimmer's rule (cos>=0.4, top15)
hit=tot_true=tot_pred=self_top1=0; ex=[]
for k,t in zip(range(len(te)),ok[te]):
    s=U@P[k]; s_true=U@U[t]; s_true[t]=-1
    true=set(np.where(s_true>=0.4)[0][np.argsort(-s_true[s_true>=0.4])][:15].tolist())
    self_top1+= int(np.argmax(s)==t)
    s2=s.copy(); s2[t]=-1; pred=set(np.argsort(-s2)[:15][np.sort(-s2)[:15]<=-0.4].tolist())
    hit+=len(true&pred); tot_true+=len(true); tot_pred+=len(pred)
    if k<6: ex.append((M.tokens[t],[M.tokens[i] for i in np.argsort(-s2)[:5]],[M.tokens[i] for i in list(true)[:5]]))
print(f"induced vector's nearest token is itself: {self_top1/len(te):.2f}; neighbour precision {hit/max(tot_pred,1):.2f} recall {hit/max(tot_true,1):.2f} (pred {tot_pred}, true {tot_true})")
for e in ex: print("  ",e)
# apply to jargon: induce from pieces-context (treat the word's occurrences: first piece position)
def induce(word):
    ids_w=TOK.encode(word,add_special_tokens=False).ids; acc=np.zeros(256); n=0
    for t in texts:
        if word not in t.lower(): continue
        ids=TOK.encode(t,add_special_tokens=False).ids
        for i in range(len(ids)-len(ids_w)+1):
            if ids[i:i+len(ids_w)]==ids_w:
                lo=max(0,i-W); hi=min(len(ids),i+len(ids_w)+W); c=ids[lo:i]+ids[i+len(ids_w):hi]
                acc+=E[c].sum(0); n+=1
    v=acc/max(n,1); v/=np.linalg.norm(v)+1e-9; p=v@A; p/=np.linalg.norm(p)+1e-9; s=U@p
    o=np.argsort(-s)[:8]; return n,[(M.tokens[i],round(float(s[i]),2)) for i in o]
for w in ['bluesky','muninn','wgsl','atproto','remex','sparseup','webgpu','haiku']: print(w,induce(w))
