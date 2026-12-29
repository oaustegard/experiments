import numpy as np, ctypes, os
from concurrent.futures import ThreadPoolExecutor
_l=ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)),"libfdtd.so")); C=343.0
fp=np.ctypeslib.ndpointer(np.float32,flags="C"); ip=np.ctypeslib.ndpointer(np.int32,flags="C"); bp=np.ctypeslib.ndpointer(np.uint8,flags="C")
_l.run.argtypes=[ctypes.c_int]*3+[bp,fp,fp]+[ctypes.c_float]*3+[bp,ctypes.c_int,ctypes.c_int,ip,fp,ctypes.c_int,ip,fp]
def sim(L,n,gam,src,recs,fs,T,solids=(),gs=0.1,c=C):
    """L (m) box with n cells per axis, gam = specific admittance of the 6 walls (x0,x1,y0,y1,z0,z1); src/recs in metres.
    Volume-velocity style impulse source. solids: list of (lo, hi, gamma) boxes in metres. Returns out[rec, step]."""
    L=np.asarray(L,float); n=np.asarray(n); h=L/n; k=1/fs; lam=c*k/h; l2=np.round(lam**2*2**20)/2**20
    assert l2.sum()<=1.0,("unstable",l2.sum())
    s=n+2; air=np.zeros(s,bool); air[1:-1,1:-1,1:-1]=True
    G=np.zeros(tuple(s)+(3,2),np.float32)  # admittance on each closed face
    ctr=[(np.arange(s[a])-0.5)*h[a] for a in range(3)]; sg=np.zeros(s,np.float32)
    for lo,hi,g in solids:
        m=np.ix_(*[(ctr[a]>lo[a])&(ctr[a]<hi[a]) for a in range(3)]); air[m]=False; sg[m]=g
    cc=np.full(s,2.0); bb=np.zeros(s)
    w=np.zeros(s,np.float32)
    for a in range(3):
        for d,wall in ((1,2*a),(-1,2*a+1)):      # neighbour at -1 (low wall), +1 (high wall)
            nb=np.roll(air,d,axis=a); gnb=np.roll(sg,d,axis=a).copy()
            idx=[slice(None)]*3; idx[a]=1 if d==1 else s[a]-2
            gnb[tuple(idx)]=gam[wall]
            cc-=np.where(nb,l2[a],0); bb+=np.where(nb,0,0.5*lam[a]*gnb)
    key=np.stack([np.round(cc,6),np.round(bb,7)],-1)[air]; U,inv=np.unique(key,axis=0,return_inverse=True); assert len(U)<255,len(U)
    code=np.zeros(s,np.uint8); code[air]=inv.ravel()+1
    tc=np.r_[0,U[:,0]].astype(np.float32); tb=np.r_[0,U[:,1]].astype(np.float32)
    # trilinear weights so that positions are continuous
    def tri(p):
        q=np.asarray(p)/h+0.5; i=np.clip(np.floor(q).astype(int),1,n-1); f=np.clip(q-i,0,1); I=[];W=[]
        for dx in (0,1):
            for dy in (0,1):
                for dz in (0,1):
                    j=i+[dx,dy,dz]; ww=np.prod([f[t] if e else 1-f[t] for t,e in enumerate((dx,dy,dz))])
                    I.append(j[0]*s[1]*s[2]+j[1]*s[2]+j[2]); W.append(ww*air[tuple(j)])
        W=np.array(W); return np.array(I),W/max(W.sum(),1e-9)
    st=int(T*fs); si,sw=tri(src); sig=np.zeros((st,8),np.float32); amp=C*C*k*k/np.prod(h)
    sig[1]=sw*amp; sig[2]=-0  # impulse in d(volume velocity)/dt -> pressure = monopole Green's function
    R=np.array([tri(r) for r in recs],dtype=object); ri=np.concatenate([r[0] for r in R]).astype(np.int32); rw=np.array([r[1] for r in R],float)
    uq,iv=np.unique(ri,return_inverse=True); out=np.zeros((len(uq),st),np.float32)
    _l.run(*map(int,s),code.ravel(),tc,tb,*map(float,l2),np.zeros(1,np.uint8),st,8,si.astype(np.int32),sig,len(uq),uq.astype(np.int32),out)
    return np.einsum('rw,rwt->rt',rw,out[iv.reshape(-1,8)])
def tf(y,fs,f):
    t=np.arange(1,y.shape[-1]+1)/fs; return y@np.exp(-2j*np.pi*np.outer(t,f))/fs
