import itertools, numpy as np, random
from check import *
def ties(lab,Q):
    n=len(lab); m=(n-1)//2; H=Hmat(n); s=profile(lab); out=[]
    for q in range(1,Q+1):
        s=H.dot(s)
        if s[m-1]==s[m]: out.append(q)
    return out
def sym(lab):
    x=sorted(lab,reverse=True); n=len(x); return len({x[i]+x[n-1-i] for i in range(n)})==1
worst={}
for n,V in ((5,40),(7,16),(9,13)):
    m=(n-1)//2; mx=0; viol=[]
    for c in itertools.combinations(range(V),n):
        lab=list(c)
        if sym(lab): continue
        t=ties(lab,60)
        mx=max(mx,len(t))
        if len(t)>m-1: viol.append((lab,t))
    print(f"n={n} values<{V}: asymmetric lists={sum(1 for _ in itertools.combinations(range(V),n))}, max #exceptional q<=60: {mx} (bound {m-1}), violations {viol[:3]}")
# Lemma 2 random real vectors
viol=0
for _ in range(20000):
    n=random.randint(3,12); v=np.random.randn(n); v-=v.mean()
    Lv=2*v-np.roll(v,1)-np.roll(v,-1)
    S=lambda u: np.cumsum(np.sort(u)[::-1])[:-1]
    s=np.concatenate([[0],S(v),[0]])
    Hs=np.array([4*s[k] if 2*k==n else 2*s[k]+s[n-k-1]+s[n-k+1] for k in range(1,n)])
    viol+=(S(Lv)>Hs+1e-9).any()
print("Lemma 2 violations on 20000 random real vectors:",viol)
