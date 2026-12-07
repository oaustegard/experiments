import itertools

import model2vec.sparse as ms
import numpy as np
from lib import *
from p4 import QS, did, docs, pool
from p6 import NQ

nd=len(docs); texts,cdoc=build(docs,350,'prefix'); titles=[d['title'] for d in docs]
allQ={'free':QS['free'],'hard':QS['hard'],'nav':NQ}
def mrr(S,Q):
    rr=0
    for i,q in enumerate(Q):
        t=did[q['chunk_id'].rsplit('#',1)[0]]; s=S[i]; r=1+int((s>s[t]).sum()); rr+= 1/r if (r<=10 and s[t]>0) else 0
    return rr/len(Q)
def run(k1,le,nc,pe):
    M.k1=k1; M.length_exponent=le; M.norm_coefficient=nc; ms._POOL_EXPONENT=pe
    X=M.encode_document(texts+titles).tocsr(); Xb=X[:len(texts)]; Xt=X[len(texts):]
    out=[]
    for n,Q in allQ.items():
        Qm=M.encode_query([q['query'] for q in Q]); S=np.asarray((Qm@Xb.T).todense()); St=np.asarray((Qm@Xt.T).todense())
        out.append(mrr(np.maximum(pool(S,cdoc,nd),St),Q))
    return out
base=run(0.2,0.4,2.0,0.7); print("stock (k1 .2, len .4, norm 2, pool .7): free %.3f hard %.3f nav %.3f"%tuple(base))
res=[]
for k1,le,nc,pe in itertools.product([0.1,0.2,0.4,0.8,1.6],[0.2,0.4,0.6],[1.0,1.5,2.0,2.5,3.0],[0.5,0.7,1.0]):
    r=run(k1,le,nc,pe); res.append(((k1,le,nc,pe),r,np.mean(r)))
res.sort(key=lambda x:-x[2])
print("top 8 by mean MRR:"); [print("  ",p,"free %.3f hard %.3f nav %.3f"%tuple(r),"mean %.3f"%m) for p,r,m in res[:8]]
print("stock mean %.3f; best mean %.3f; worst %.3f"%(np.mean(base),res[0][2],res[-1][2]))
# one-at-a-time sensitivity
for name,idx,vals in [('k1',0,[0.1,0.2,0.4,0.8,1.6]),('len',1,[0.2,0.4,0.6]),('norm',2,[1.0,1.5,2.0,2.5,3.0]),('pool',3,[0.5,0.7,1.0])]:
    row=[]
    for v in vals:
        p=[0.2,0.4,2.0,0.7]; p[idx]=v; r=[x for x in res if list(x[0])==p][0]; row.append(f"{v}: {r[1][0]:.3f}/{r[1][1]:.3f}/{r[1][2]:.3f}")
    print(name,' | '.join(row))
