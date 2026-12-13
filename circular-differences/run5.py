import itertools, numpy as np, random
from check import *
random.seed(11)
n=11; R=12
for name,lab in (("consec",list(range(1,12))),("rand",random.sample(range(10000),11)),("ties",[random.randint(0,5) for _ in range(11)])):
    srt=sorted(lab); first,rest=srt[0],srt[1:]
    xs=star(lab)[None,:]; Ss={r:Sk(Dr(xs,r))[0] for r in range(1,R+1)}
    best={r:(-1,0) for r in range(1,R+1)}; viol=0
    it=itertools.permutations(rest)
    while True:
        chunk=list(itertools.islice(it,300000))
        if not chunk: break
        A=np.hstack([np.full((len(chunk),1),first),np.array(chunk,dtype=np.int64)])
        B=A
        for r in range(1,R+1):
            B=np.roll(B,-1,axis=1)-B
            S=np.cumsum(-np.sort(-np.abs(B),axis=1),axis=1)
            viol+=int((S>Ss[r]).any(axis=1).sum())
            l1=S[:,-1]; M=l1.max(); c=int((l1==M).sum())
            bM,bc=best[r]
            best[r]=(M,c) if M>bM else ((M,bc+c) if M==bM else (bM,bc))
    pc=predicted_counts(lab,R) if len(set(lab))==n else None
    print(name,"violations",viol,"N:",[best[r][1] for r in range(1,R+1)],"formula:",[pc[r] for r in range(1,R+1)] if pc else "-", flush=True)
