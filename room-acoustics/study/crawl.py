"""Speaker on the listener's seat, phone at the spots the page suggests: what do the recordings add, and does
refitting the room find better spots?   python3 crawl.py 6 ../results/crawl.json 3   (seeds, output, processes)"""
from study import *
def pairwise(P,f,M=None):          # scores of recorded spots: own common curve; or helped by the model's curve at the same spots
    D=smooth_db(P,f,frac=6)[:,B]; return D
def top(S,p,k,taken=(),gap=.8):
    o=[]
    for i in np.argsort(S):
        if all(np.hypot(*(p[i]-p[j]))>=gap for j in list(o)+list(taken)): o.append(int(i))
        if len(o)==k: break
    return o
def one3(a):
    room,ev,seed=a; rng=np.random.default_rng(seed); L=np.array(ROOMS[room]["L"]); fr,f,P=data(room,ev); src=np.array(ROOMS[room]["S"][ev][:2])
    d=np.minimum(fr*L[:2],(1-fr)*L[:2]).min(1); cand=np.where((d>.12)&(d<.9)&(np.hypot(*((fr*L[:2]-src).T))>1.0))[0]; T=score(P[cand],f); fc=fr[cand]; p=fc*L[:2]
    L0=L*np.exp(PH[0]*rng.normal()+PH[1]*rng.normal(size=3)); g=[.03]*3; W=lambda g:[g[0],g[0],g[1],g[1],g[2],g[2]]
    M=model(room,ev,L0,W(g),fc,f,ppw_h=HR[room],T=.8); S=score(M,f); out=dict(room=room,ev=ev,seed=seed,med=float(np.median(T)),best=float(T.min()),corner=float(np.mean([T[np.argmin(((fc-np.array(q))**2).sum(1))] for q in ((0,0),(0,1),(1,0),(1,1))])))
    t5=top(S,p,5); t8=top(S,p,8); Mc=Q@(Q.T@smooth_db(M,f,frac=6)[:,B].mean(0))
    def rank(idx,Mm,Mcm):           # what the page can know: own cubic only, or measured minus modelled at the same spots
        D=smooth_db(P[cand[idx]],f,frac=6)[:,B]; m=smooth_db(Mm[idx],f,frac=6)[:,B]; own=detrend_common(D).std(1); hlp=(D-Q@(Q.T@(D-m).mean(0))-Mcm).std(1); return own,hlp
    out["pick"]=float(T[t5[0]])
    for n,idx in (("3",t5[:3]),("5",t5),("8",t8)):
        own,hlp=rank(idx,M,Mc); out["oracle"+n]=float(T[idx].min()); out["own"+n]=float(T[idx[int(np.argmin(own))]]); out["helped"+n]=float(T[idx[int(np.argmin(hlp))]]); out["errown"+n]=float(np.abs(own-T[idx]).mean()); out["errhelped"+n]=float(np.abs(hlp-T[idx]).mean())
    frm=fc[t5]+rng.normal(size=(5,2))*.07/L[:2]; Le,ge=fit(room,ev,frm,f,P[cand[t5]],L0,*PH); M2=model(room,ev,Le,W(ge),fc,f,ppw_h=HR[room],T=.8); S2=score(M2,f)
    more=top(S2,p,3,taken=t5); idx=t5+more; Mc2=Q@(Q.T@smooth_db(M2,f,frac=6)[:,B].mean(0)); own,hlp=rank(idx,M2,Mc2)
    out.update(oracle53=float(T[idx].min()),own53=float(T[idx[int(np.argmin(own))]]),helped53=float(T[idx[int(np.argmin(hlp))]]),err0=float(np.abs(L0/L-1).mean()),err=float(np.abs(Le/L-1).mean()),refit_pick=float(T[np.argmin(S2)]))
    out["spec0"]=float(np.median([np.corrcoef(x,y)[0,1] for x,y in zip(detrend_common(curves(P[cand],f)),detrend_common(curves(M,f)))])); out["spec"]=float(np.median([np.corrcoef(x,y)[0,1] for x,y in zip(detrend_common(curves(P[cand],f)),detrend_common(curves(M2,f)))])); return out
if __name__=="__main__":
    nd=int(sys.argv[1]); t=time.time(); jobs=[(r,c,s) for s in range(nd) for r in ROOMS for c in (1,2)]
    with ProcessPoolExecutor(int(sys.argv[3])) as ex: R=list(ex.map(one3,jobs))
    json.dump(dict(mean={k:round(float(np.mean([r[k] for r in R])),3) for k in R[0] if k not in ("room","ev","seed")},cases=[{k:round(v,3) if isinstance(v,float) else v for k,v in r.items()} for r in R]),open(sys.argv[2],"w"),indent=0)
    for k in R[0]:
        if k not in ("room","ev","seed"): print(f"{k:10s} {np.mean([r[k] for r in R]):.3f}")
    print(round(time.time()-t),"s")
