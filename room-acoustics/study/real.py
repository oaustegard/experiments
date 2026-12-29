"""Same scoring as study.py, but the size error is the one MoGe-2 actually made on that room's photos (axes the photo shows use the photo's value;
the axis no photo shows is the tape value times the mean factor of the others)."""
from study import *
G=json.load(open("../results/photo_planes.json"))   # written by geo.py
AX={"ListeningRoom":0,"VRLab-000":1,"VRLab-001":0,"RoomB":0}   # which room axis the photo's cross-wall is; ProductRoom shows no complete wall
def scales():
    o=[]
    for k,v in G.items():
        room=k.split("-")[0]; p=v["planes"]; L=np.array(ROOMS[room]["L"]); H=p["Hhi"][0]-p["Hlo"][0]; A=(p["Ahi"][0]-p["Alo"][0]) if p["Ahi"] and p["Alo"] else None
        f=np.full(3,np.nan); f[2]=H/L[2]; ax=AX.get(k,AX.get(room))
        if A: f[ax]=A/L[ax]
        m=np.exp(np.nanmean(np.log(f))); g=np.where(np.isnan(f),m,f)
        o.append(dict(photo=k,room=room,fov=round(v["info"]["fov"],1),height=round(H,3),width=A and round(A,3),height_err=round(H/L[2]-1,4),width_err=round(A/L[ax]-1,4) if A else None,shape_err=round(f[ax]/f[2]-1,4) if A else None,factor=g.round(4).tolist()))
    return o
if __name__=="__main__":
    Z=scales()
    for z in Z: print(z)
    if len(sys.argv)>1:
        arms=["tape","photo","photo+1","photo+3"]; t=time.time(); rooms=sys.argv[2].split(","); I=[(i,z) for i,z in enumerate(Z) if z["room"] in rooms]
        with ProcessPoolExecutor(4) as ex: R=list(ex.map(one,[(z["room"],c,100+i,arms,np.array(z["factor"])) for i,z in I for c in (1,2)]))
        json.dump(dict(photos=Z,runs=R),open(sys.argv[1],"w"),indent=0); report(R,arms); print(round(time.time()-t),"s")
