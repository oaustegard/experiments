import numpy as np
f=np.float32
def pw(a):
    n=len(a)
    if n<8:
        r=f(0)
        for v in a: r=f(r+v)
        return r
    if n<=128:
        r=a[:8].copy(); i=8
        while i<n-n%8: r=r+a[i:i+8]; i+=8
        s=f(f(f(r[0]+r[1])+f(r[2]+r[3]))+f(f(r[4]+r[5])+f(r[6]+r[7])))
        for v in a[i:]: s=f(s+v)
        return s
    m=n//2; m-=m%8
    return f(pw(a[:m])+pw(a[m:]))
def blocks(a):
    s=f(0)
    for i in range(0,len(a),8192): s=f(s+pw(a[i:i+8192]))
    return s
rng=np.random.default_rng(0); nb=nw=nd=0; N=100
for _ in range(N):
    a=rng.random(int(rng.integers(8193,60000)),dtype=f); m=a.mean(); b=f(blocks(a)/f(len(a))); w=f(pw(a)/f(len(a)))
    nb+=m==b; nw+=m==w; nd+=b!=w
print(f"NumPy {np.__version__}: of {N} float32 arrays longer than 8,192, mean() equals the 8,192-block sum on {nb} and the whole-array pairwise sum on {nw}; the two differ on {nd}")
