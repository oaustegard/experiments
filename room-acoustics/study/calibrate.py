"""Are the swings the simulation predicts as large as the measured ones?   python3 calibrate.py ../results/calibrate.json
The page prints predicted and recorded dB side by side, with the published room size and the page's absorption of 0.03."""
from study import *
def go(a):
    room,ev=a; L=np.array(ROOMS[room]["L"]); fr,f,P=data(room,ev); src=np.array(ROOMS[room]["S"][ev][:2]); d=np.minimum(fr*L[:2],(1-fr)*L[:2]).min(1); c=np.where((d>.12)&(d<.9)&(np.hypot(*((fr*L[:2]-src).T))>1.0))[0][::2]
    T=score(P[c],f); S=score(model(room,ev,L,[.03]*6,fr[c],f,ppw_h=HR[room],T=.8),f); return dict(room=room,ev=ev,measured=T.tolist(),predicted=S.tolist())
if __name__=="__main__":
    with ProcessPoolExecutor(4) as ex: R=list(ex.map(go,[(r,s) for r in ROOMS for s in (1,2)]))
    T=np.concatenate([r["measured"] for r in R]); S=np.concatenate([r["predicted"] for r in R]); q=[float(np.median(r["predicted"])/np.median(r["measured"])) for r in R]
    o=dict(maps=[dict(room=r["room"],speaker=r["ev"],ratio=round(k,3)) for r,k in zip(R,q)],ratio_median=round(float(np.median(q)),3),ratio_min=round(min(q),3),ratio_max=round(max(q),3),typical_difference_db=round(float(np.abs(T-S).mean()),3),places=len(T)); print(o); json.dump(o,open(sys.argv[1],"w"),indent=1)
