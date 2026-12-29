"""Speakers against a wall, alone or as a pair, and a subwoofer anywhere: does a simulated room still pick good places when the choice is that narrow?
  python3 walls.py ../results/walls.json 3      (4 photo-sized errors per map, plus the true size)
A pair plays the same bass, so its response is the sum of two complex responses; the measured grids have both."""
import json,sys
from study import *
F=26.25+.75*np.arange(191)
def spec(room,ev):
    z=np.load(f"tf_{room}_s{ev}_{ROOMS[room]['h']}.npz"); H=z["H"]; f=float(z["df"])*np.arange(H.shape[1]); i=np.searchsorted(f,F)-1; a=(F-f[i])/(f[i+1]-f[i])
    t=np.fft.irfft(H,axis=1); lag=np.argmax(np.abs(t).max(0)); w=np.exp(2j*np.pi*f*lag/(t.shape[1]*float(z["df"]))); G=H*w; return ((1-a)*G[:,i]+a*G[:,i+1])*np.exp(-2j*np.pi*F*lag/(t.shape[1]*float(z["df"])))   # interpolate with the bulk delay taken out
def pairs(p,L,src):          # p: metres. two places on one wall, 1 to 3.2 m apart, about equally far from the seat, seen 25 to 80 degrees apart
    d=np.stack([p[:,0],L[0]-p[:,0],p[:,1],L[1]-p[:,1]],1); out=[]
    for w in range(4):
        ax=1 if w<2 else 0; i=np.where((d[:,w]>.1)&(d[:,w]<.45))[0]
        for a in range(len(i)):
            for b in range(a+1,len(i)):
                u,v=i[a],i[b]; s=abs(p[u,ax]-p[v,ax]); 
                if abs(d[u,w]-d[v,w])>.02 or not 1<=s<=3.2: continue
                q,r=p[u]-src,p[v]-src; m,n=np.hypot(*q),np.hypot(*r); ang=np.degrees(np.arccos(np.clip(q@r/m/n,-1,1)))
                if abs(m-n)<.35 and 25<=ang<=80 and min(m,n)>.8: out.append((u,v))
    return np.array(out).reshape(-1,2)
def shortlist(S,near,k,taken=()):
    o=[]
    for i in np.argsort(S):
        if all(near(i,j) for j in o): o.append(int(i))
        if len(o)==k: break
    return o
def one(a):
    room,ev,seed=a; rng=np.random.default_rng(seed+1); L=np.array(ROOMS[room]["L"]); src=np.array(ROOMS[room]["S"][ev][:2]); fr,_,_=data(room,ev); p=fr*L[:2]; H=spec(room,ev)
    L0=L if seed<0 else L*np.exp(PH[0]*rng.normal()+PH[1]*rng.normal(size=3)); d=np.minimum(p,L[:2]-p).min(1); far=np.hypot(*(p-src).T); wall=np.where((d>.1)&(d<.45)&(far>1))[0]; floor=np.where((d>.1)&(far>.8))[0][::2]; two=pairs(p,L,src)
    M=cmodel(room,ev,L0,[.03]*6,fr); out=dict(room=room,ev=ev,seed=seed)
    for name,T,P,near in (("wall",np.abs(H[wall])**2,np.abs(M[wall])**2,lambda i,j:np.hypot(*(p[wall[i]]-p[wall[j]]))>.8),("sub",np.abs(H[floor])**2,np.abs(M[floor])**2,lambda i,j:np.hypot(*(p[floor[i]]-p[floor[j]]))>.8),
        ("pair",*( (np.abs(X[two[:,0]]+X[two[:,1]])**2 for X in (H,M)) if len(two) else (None,None)),lambda i,j:np.abs(p[two[i]]-p[two[j]]).sum()>.5)):
        if T is None or len(T)<8: continue
        t,s=score(T,F),score(P,F); k=shortlist(s,near,5); out[name]=dict(n=len(t),typical=float(np.median(t)),worst=float(t.max()),best=float(t.min()),pick=float(t[k[0]]),three=float(t[k[:3]].min()),five=float(t[k].min()),rank=float(spearmanr(t,s)[0]),ratio=float(np.median(s)/np.median(t)))
    return out
def cmodel(room,ev,L,gam,fr):       # lib.model, keeping the phase
    r=ROOMS[room]; L0=np.array(r["L"]); n=np.maximum(8,np.round(L0/HR[room])).astype(int); fs=343*np.sqrt(sum((n/np.array(L))**2))*1.002; src=np.array(r["S"][ev])/L0*L; src[2]=.2
    y=sim(L,n,gam,src,np.c_[fr*np.array(L)[:2],np.full(len(fr),r["z"])],fs,.8); w=np.ones(y.shape[1]); k=len(w)//5; w[-k:]=.5+.5*np.cos(np.pi*np.arange(k)/k); return tf(y*w,fs,F)
if __name__=="__main__":
    with ProcessPoolExecutor(int(sys.argv[2])) as ex: R=list(ex.map(one,[(r,e,s) for r in ROOMS for e in (1,2) for s in (-1,0,1,2,3)]))
    o={}
    for kind in ("true","photo"):
        for name in ("wall","pair","sub"):
            q=[r[name] for r in R if name in r and (r["seed"]<0)==(kind=="true")]; o[f"{name}_{kind}"]={k:round(float(np.mean([x[k] for x in q])),3) for k in q[0]}|dict(cases=len(q)); print(name,kind,o[f"{name}_{kind}"])
    json.dump(dict(mean=o,cases=R),open(sys.argv[1],"w"))
