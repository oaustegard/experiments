import itertools, numpy as np, math, sys, random

def tour_ranks(n):
    # edges per paper, return cycle of ranks (1-based)
    E=[(1,n)]
    i=1
    while i < n/2:
        E += [(i,n-i),(i+1,n+1-i)]; i+=1
    if n%2==0: E.append((n//2,n//2+1))
    adj={v:[] for v in range(1,n+1)}
    for a,b in E: adj[a].append(b); adj[b].append(a)
    assert all(len(v)==2 for v in adj.values()), adj
    cyc=[1]; prev=None; cur=1
    while True:
        nxt=[w for w in adj[cur] if w!=prev][0] if prev else adj[cur][0]
        if nxt==1: break
        cyc.append(nxt); prev,cur=cur,nxt
    assert len(cyc)==n
    return cyc

def Dr(A, r):
    for _ in range(r): A = np.roll(A,-1,axis=-1) - A
    return A

def Sk(A):  # rows: sum of k largest of |.|
    return np.cumsum(-np.sort(-np.abs(A),axis=-1),axis=-1)

def allperms(labels):
    # fix first element = labels[0] (choose the min), permute the rest
    lab=sorted(labels)
    first, rest = lab[0], lab[1:]
    P=np.array(list(itertools.permutations(rest)),dtype=object if max(map(abs,labels))>10**6 else np.int64)
    return np.hstack([np.full((len(P),1),first,dtype=P.dtype),P])

def star(labels):
    x=sorted(labels,reverse=True); n=len(x)
    return np.array([x[r-1] for r in tour_ranks(n)],dtype=np.int64)

def check_thm1(labels, R=12):
    A=allperms(labels); xs=star(labels)[None,:]
    bad=0; res={}
    for r in range(1,R+1):
        Sa=Sk(Dr(A,r)); Ss=Sk(Dr(xs,r))
        v=(Sa>Ss).any(axis=1).sum()
        bad+=v
        l1=Sa[:,-1]; M=l1.max()
        res[r]=(int(M), int((l1==M).sum()), int(Ss[0,-1]))
    return bad, res

def Hmat(n):
    H=np.zeros((n-1,n-1),dtype=object)
    for k in range(1,n):
        if 2*k==n: H[k-1,k-1]+=4
        else:
            H[k-1,k-1]+=2
            for j in (n-k-1,n-k+1):
                if 1<=j<=n-1: H[k-1,j-1]+=1
    return H

def profile(labels):  # n * S(centered x), exact ints
    x=sorted(labels,reverse=True); n=len(x); T=sum(x)
    return np.array([n*sum(x[:k])-k*T for k in range(1,n)],dtype=object)

def predicted_counts(labels,R):
    n=len(labels); out={}
    if n%2==0:
        m=n//2
        return {r: math.factorial(m)*math.factorial(m-1) for r in range(1,R+1)}
    m=(n-1)//2; H=Hmat(n); s=profile(labels)
    for r in range(1,R+1):
        q=r//2; t=min(q,m)
        U=2**t*math.factorial(m-t)*math.factorial(m+1-t); V=2*math.factorial(m-t)**2
        if r%2: out[r]=V
        else:
            sq=s.copy()
            for _ in range(q): sq=H.dot(sq)
            out[r]= 2*U-V if sq[m-1]==sq[m] else U
    return out

if __name__=="__main__":
    print(tour_ranks(9))
