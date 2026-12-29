"""photo-like room estimate -> optional mic calibration -> speaker-placement map, scored against the measured map."""
from lib import *; import sys,json,time
from scipy.stats import spearmanr
from concurrent.futures import ProcessPoolExecutor
B=(F>=30)&(F<=150); X=np.vander((np.log2(F[B])-np.log2(67))/1.2,4); Q,_=np.linalg.qr(X); HR=dict(ListeningRoom=.18,VRLab=.2,ProductRoom=.22,RoomB=.18)
PH=(.08,.03)   # photo: global scale sd, per-axis sd (MoGe-2 metric depth with known focal length: 6-10% on NYUv2 / iBims-1)
def curves(P,f,frac=12): return smooth_db(P,f,frac=frac)[:,B]
def detrend_common(D):   # subtract one smooth curve (cubic in log f), shared by all positions: speaker + mic response
    m=D.mean(0); return D-(Q@(Q.T@m))
def score(P,f):          # unevenness of the 30-150 Hz response at 1/6 octave, dB, per candidate
    D=detrend_common(smooth_db(P,f,frac=6)[:,B]); return D.std(1)
def resid(th,room,s,fr,f,D):
    L=np.exp(th[:3]); g=np.exp(th[3:6]); M=curves(model(room,s,L,[g[0],g[0],g[1],g[1],g[2],g[2]],fr,f,ppw_h=HR[room],T=.8),f); return detrend_common(M-D)
def fit(room,s,fr,f,P,L0,sd_scale,sd_axis,sig=5.0,starts=(-.15,-.1,-.05,0,.05,.1,.15)):
    D=curves(P,f); Ci=np.linalg.inv(sd_scale**2*np.ones((3,3))+sd_axis**2*np.eye(3)); C=np.linalg.cholesky(Ci).T; mu=np.r_[np.log(L0),np.log([.03]*3)]
    keep=np.sqrt(1/6)                       # model error is correlated along frequency: count 1 point in 6
    def r(th):
        e=resid(th,room,s,fr,f,D).ravel()/sig; e=np.sign(e)*np.sqrt(2*(np.sqrt(1+e**2)-1)); return np.r_[e*keep,C@(th[:3]-mu[:3]),(th[3:]-mu[3:])/.8]
    use=[d for d in starts if abs(d)<2.5*max(sd_scale,.001)] or [0]
    c=sorted(((r(mu+np.r_[[d]*3,0,0,0])**2).sum(),d) for d in use); best=None
    for _,d in c[:3]:
        th=mu+np.r_[[d]*3,0,0,0]; e=r(th); lam=1.
        for it in range(7):
            J=np.empty((len(e),6))
            for j in range(6): dt=np.zeros(6); dt[j]=.01 if j<3 else .15; J[:,j]=(r(th+dt)-e)/dt[j]
            A=J.T@J; ok=False
            for _ in range(3):
                st=-np.linalg.solve(A+lam*np.diag(np.diag(A)),J.T@e); st=np.clip(st,-.8,.8); st[:3]=np.clip(st[:3],-.05,.05); e2=r(th+st)
                if (e2**2).sum()<(e**2).sum(): ok=True; gain=(e**2).sum()-(e2**2).sum(); th=th+st;e=e2;lam/=3;break
                lam*=4
            if not ok or gain<.02: break
        if best is None or (e**2).sum()<best[0]: best=((e**2).sum(),th)
    return np.exp(best[1][:3]),np.exp(best[1][3:])
_c={}
def data(room,s):
    if (room,s) not in _c: _c[room,s]=load(room,s)
    return _c[room,s]
def one(a):
    room,cal,seed,arms=a[:4]; rng=np.random.default_rng(seed); ev=3-cal; L=np.array(ROOMS[room]["L"])
    fr,f,P=data(room,ev); d=np.minimum(fr*L[:2],(1-fr)*L[:2]).min(1); cand=np.where((d>.12)&(d<.9)&(np.hypot(*((fr*L[:2]-np.array(ROOMS[room]["S"][ev][:2])).T))>1.0))[0]
    cand=cand[::max(1,len(cand)//160)]; T=score(P[cand],f)
    L0=L*np.exp(PH[0]*rng.normal()+PH[1]*rng.normal(size=3))
    if len(a)>4: L0=L*a[4]                                           # a real photo's scale error instead of a drawn one
    frc,fc,Pc=data(room,cal); dc=np.minimum(frc*L[:2],(1-frc)*L[:2]).min(1); ok=np.where(dc>.5)[0]; mics=rng.choice(ok,6,replace=False)
    frm=frc[mics]+rng.normal(size=(6,2))*.07/L[:2]; out=dict(room=room,cal=cal,seed=seed,photo_err=(L0/L-1).round(4).tolist(),n=len(cand),med=float(np.median(T)),best=float(T.min()),worst=float(T.max()))
    g0=np.array([.03]*3); est={}
    if "tape" in arms: est["tape"]=(L,g0)
    if "photo" in arms: est["photo"]=(L0,g0)
    if "photo2x" in arms: est["photo2x"]=(L*(L0/L)**2,g0)          # twice the error, same direction
    if "generic" in arms: est["generic"]=(np.array([4.5,6.0,2.6]),g0)   # control: one fixed room for every case, positions as fractions
    for k in (1,3,6):
        if f"photo+{k}" in arms: est[f"photo+{k}"]=fit(room,cal,frm[:k],fc,Pc[mics[:k]],L0,*PH)
        if f"tape+{k}" in arms: est[f"tape+{k}"]=fit(room,cal,frm[:k],fc,Pc[mics[:k]],L,.005,.005)
    for k,(Le,g) in est.items():
        M=model(room,ev,Le,[g[0],g[0],g[1],g[1],g[2],g[2]],fr[cand],f,ppw_h=HR[room],T=.8); S=score(M,f); i=np.argsort(S)
        DA=detrend_common(curves(P[cand],f)); DM=detrend_common(curves(M,f))
        out[k]=dict(rho=float(spearmanr(S,T)[0]),pick=float(T[i[0]]),predbest=int(i[0]),pct=float((T<T[i[0]]).mean()),top5=float(T[i[:5]].mean()),best5=float(T[i[:5]].min()),spec=float(np.median([np.corrcoef(a,b)[0,1] for a,b in zip(DA,DM)])),rms=float(np.sqrt(((DA-DM)**2).mean())),dim_err=(np.array(Le)/L-1).round(4).tolist(),gam=np.round(g,4).tolist())
    for k in (1,3,6): out[f"direct{k}"]=float(np.mean([T[rng.choice(len(T),k,replace=False)].min() for _ in range(400)]))
    return out
def report(R,arms):
    for room in sorted({r["room"] for r in R})+["ALL"]:
        q=[r for r in R if room in (r["room"],"ALL")]; m=lambda f:np.mean([f(r) for r in q])
        print(f"{room} (n={len(q)}): unevenness dB  best {m(lambda r:r['best']):.2f}  median {m(lambda r:r['med']):.2f}  worst {m(lambda r:r['worst']):.2f}  best of 1/3/6 measured {m(lambda r:r['direct1']):.2f}/{m(lambda r:r['direct3']):.2f}/{m(lambda r:r['direct6']):.2f}")
        for a in arms: print(f"  {a:9s} pick {m(lambda r:r[a]['pick']):.2f} dB (pct {100*m(lambda r:r[a]['pct']):.0f}) best-of-its-top5 {m(lambda r:r[a]['best5']):.2f}  rank corr {m(lambda r:r[a]['rho']):.2f}  spectrum corr {m(lambda r:r[a]['spec']):.2f}  rms {m(lambda r:r[a]['rms']):.1f} dB  |dim err| {100*m(lambda r:np.abs(r[a]['dim_err']).mean()):.1f}%")
if __name__=="__main__":
    rooms=sys.argv[1].split(","); nd=int(sys.argv[2]); arms=sys.argv[3].split(","); t=time.time()
    jobs=[(r,c,s,arms) for s in range(nd) for r in rooms for c in (1,2)]
    with ProcessPoolExecutor(4) as ex: R=list(ex.map(one,jobs))
    json.dump(R,open(sys.argv[4],"w"),indent=0); report(R,arms); print(round(time.time()-t),"s")
