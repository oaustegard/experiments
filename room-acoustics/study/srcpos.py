"""Speaker position from the measured arrival times (Room B's report does not give it). Checked on the rooms whose position is published."""
import numpy as np, sys
from scipy.optimize import least_squares
def locate(room,s,h,L,z):
    d=np.load(f"tf_{room}_s{s}_{h}.npz"); H=d["H"]; df=float(d["df"]); f=np.arange(H.shape[1])*df
    w=np.where((f>150)&(f<900),np.sin(np.pi*np.clip((f-150)/750,0,1))**2,0); N=1<<17; E=np.abs(np.fft.ifft(H*w,N,axis=1)); dt=1/(N*df)   # analytic band envelope
    T=int(.06/dt); E=E[:,:T]; pk=E.max(1,keepdims=True); t=np.argmax(E>.35*pk,1)*dt; p=(d["ij"]-1)/31*np.array(L[:2])
    def r(q): return (np.sqrt(((p-q[:2])**2).sum(1)+(z-.2)**2)/343+q[2]-t)*343
    best=min((least_squares(r,[x*L[0],y*L[1],0],loss="soft_l1",f_scale=.1) for x in (.1,.5,.9) for y in (.1,.5,.9)),key=lambda o:o.cost)
    return best.x, float(np.median(np.abs(r(best.x))))
if __name__=="__main__":
    from lib import ROOMS
    for k in sys.argv[1:]:
        R=ROOMS[k]
        for s in (1,2):
            q,e=locate(k,s,R["h"],R["L"],R["z"]); print(k,s,"found",q[:2].round(2),"published",(R["S"].get(s,"-") if k!="RoomB" else "not published"),"delay %.1f ms"%(1e3*q[2]),"median residual %.2f m"%e,flush=True)
