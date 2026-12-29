"""Write the measured rooms for the page's tests in ../test:  python3 export.py DIR
  <room>_<s>.f32, index.json, study.json   power at the page's frequencies at every grid point; the study's own scores and fit (parity.mjs)
  irs.f32, irs.json                        twelve impulse responses (sound.mjs)
  eq_<room>_<s>.f32, eq.json               power up to 300 Hz at every grid point (filters.mjs)
  room.f32, room.json                      every impulse response of one room (page.mjs)"""
import json
from study import *
FQ=26.25+.75*np.arange(191)
if __name__=="__main__":
    out=sys.argv[1]; os_=__import__("os"); os_.makedirs(out,exist_ok=True); index={}
    for room,r in ROOMS.items():
        for s in (1,2):
            fr,f,P=data(room,s); i=np.searchsorted(f,FQ)-1; a=(FQ-f[i])/(f[i+1]-f[i]); Q=((1-a)*P[:,i]+a*P[:,i+1]).astype(np.float32); Q/=Q.mean()
            Q.tofile(f"{out}/{room}_{s}.f32"); index[f"{room}_{s}"]=dict(room=room,s=s,L=r["L"],speaker=[r["S"][s][0]/r["L"][0],r["S"][s][1]/r["L"][1],.2],z=r["z"],places=fr.round(6).tolist())
    json.dump(index,open(f"{out}/index.json","w"))
    # the study's own numbers for the same inputs: a modelled map, its scores, and a fit
    room,s="ListeningRoom",1; fr,f,P=data(room,s); L=np.array(ROOMS[room]["L"])*[1.03,.98,1.02]; g=[.02,.05,.08]; pick=np.arange(0,900,37)
    M=model(room,s,L,[g[0],g[0],g[1],g[1],g[2],g[2]],fr[pick],FQ,ppw_h=.18,T=.8); j=dict(room=f"{room}_{s}",L=L.tolist(),gam=g,pick=pick.tolist(),db=(10*np.log10(M)).round(4).tolist(),score=score(M,FQ).round(5).tolist())
    mics=[100,433,777]; Q=np.fromfile(f"{out}/{room}_{s}.f32",np.float32).reshape(-1,191); L0=np.array(ROOMS[room]["L"])*[1.08,1.05,1.1]
    Le,ge=fit(room,s,fr[mics],FQ,Q[mics],L0,*PH); j["fit"]=dict(mics=mics,L0=L0.tolist(),L=Le.tolist(),gam=ge.tolist()); json.dump(j,open(f"{out}/study.json","w")); print(L0,Le,ge)
    # impulse responses
    spec=lambda room,s:np.load(f"tf_{room}_s{s}_{ROOMS[room]['h']}.npz"); rng=np.random.default_rng(5); lst=[]; X=[]
    for room,s in (("ListeningRoom",1),("RoomB",2),("VRLab",1)):
        z=spec(room,s); h=np.fft.irfft(z["H"],axis=1); rate=h.shape[1]*float(z["df"])
        for i in rng.choice(len(h),4,replace=False): lst.append(dict(room=f"{room}_{s}",place=int(i))); X.append((h[i]/np.abs(h[i]).max()).astype(np.float32))
    np.array(X).tofile(f"{out}/irs.f32"); json.dump(dict(rate=rate,n=X[0].size,list=lst),open(f"{out}/irs.json","w"))
    room,s="ListeningRoom",2; z=spec(room,s); h=np.fft.irfft(z["H"],axis=1); h=(h/np.abs(h).max()).astype(np.float32); h.tofile(f"{out}/room.f32"); a=index[f"{room}_{s}"]
    json.dump(dict(name=f"{room}_{s}",rate=h.shape[1]*float(z["df"]),n=h.shape[1],L=a["L"],speaker=a["speaker"],z=a["z"],places=a["places"]),open(f"{out}/room.json","w"))
    # power up to 300 Hz, at the frequencies of WIDE in web/js/sound.js
    W=26*2**(np.arange(86)/24); eq={}
    for name,a in index.items():
        z=spec(a["room"],a["s"]); P=np.abs(z["H"])**2; f=float(z["df"])*np.arange(P.shape[1]); E=np.stack([np.interp(np.r_[W,FQ],f,p) for p in P]); (E/E[:,len(W):].mean()).astype(np.float32).tofile(f"{out}/eq_{name}.f32"); eq[name]=dict(L=a["L"],places=a["places"])
    json.dump(dict(rooms=eq,nw=len(W)),open(f"{out}/eq.json","w"))
