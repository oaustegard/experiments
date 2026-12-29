"""Spots a person might pick without a simulation, scored on the same measured maps as study.py; and per-map counts against six random spots."""
from study import *
def go(room,ev):
    L=np.array(ROOMS[room]["L"]); fr,f,P=data(room,ev); d=np.minimum(fr*L[:2],(1-fr)*L[:2]).min(1); S=np.array(ROOMS[room]["S"][ev][:2])
    c=np.where((d>.12)&(d<.9)&(np.hypot(*((fr*L[:2]-S).T))>1.0))[0]; c=c[::max(1,len(c)//160)]; T=score(P[c],f); p=fr[c]*L[:2]
    near=lambda q:float(T[np.argmin(((p-np.array(q)*L[:2])**2).sum(1))])
    return dict(room=room,listener=ev,spots=len(c),corners=[round(near(q),2) for q in ((0,0),(0,1),(1,0),(1,1))],wall_middles=[round(near(q),2) for q in ((0,.5),(1,.5),(.5,0),(.5,1))],median=round(float(np.median(T)),2),best=round(float(T.min()),2))
if __name__=="__main__":
    M=[go(r,s) for r in ROOMS for s in (1,2)]
    for tag,files in dict(study=("study","study_roomB"),real=("real_photos","real_photos_roomB")).items():
        R=[]
        for n in files: x=json.load(open(f"../results/{n}.json")); R+=x if isinstance(x,list) else x["runs"]
        for m in M:
            q=[r for r in R if r["room"]==m["room"] and 3-r["cal"]==m["listener"]]
            m[tag]={a:round(float(np.mean([r[a]["pick"] for r in q])),2) for a in ("tape","generic","photo","photo+3") if a in q[0]}|dict(try6=round(float(np.mean([r["direct6"] for r in q])),2))
    out=dict(maps=M,corner=round(float(np.mean([m["corners"] for m in M])),2),best_corner=round(float(np.mean([min(m["corners"]) for m in M])),2),wall_middle=round(float(np.mean([m["wall_middles"] for m in M])),2),
      photo_beats_six_random=sum(m["study"]["photo"]<m["study"]["try6"] for m in M),real_photo_beats_six_random=sum(m["real"]["photo"]<m["real"]["try6"] for m in M),photo_beats_corner=int(sum(m["study"]["photo"]<np.mean(m["corners"]) for m in M)),
      spots_min=min(m["spots"] for m in M),spots_max=max(m["spots"] for m in M))
    json.dump(out,open("../results/baselines.json","w"),indent=1); [print(m) for m in M]; print({k:v for k,v in out.items() if k!="maps"})
