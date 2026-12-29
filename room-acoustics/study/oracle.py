"""How well can the box model do at all: fit six numbers to 40 mic positions of one speaker, then predict the other speaker."""
from study import *
def go(a):
    room,cal=a; r=np.random.default_rng(5); L=np.array(ROOMS[room]["L"]); fr,f,P=data(room,cal); i=r.choice(len(fr),40,replace=False); t=time.time()
    Le,g=fit(room,cal,fr[i],f,P[i],L,.03,.03,starts=(0,)); ev=3-cal; fe,f,Pe=data(room,ev); out=[]
    d=np.minimum(fe*L[:2],(1-fe)*L[:2]).min(1); c=np.where((d>.12)&(d<.9))[0][::4]; T=score(Pe[c],f)
    for nm,(l,gg) in dict(tape=(L,[.03]*3),fit40=(Le,g)).items():
        M=model(room,ev,l,[gg[0],gg[0],gg[1],gg[1],gg[2],gg[2]],fe[c],f,ppw_h=HR[room],T=.8); S=score(M,f); A,B_=detrend_common(curves(Pe[c],f)),detrend_common(curves(M,f))
        out.append((nm,"rho",round(float(spearmanr(S,T)[0]),2),"spec",round(float(np.median([np.corrcoef(x,y)[0,1] for x,y in zip(A,B_)])),2),"rms",round(float(np.sqrt(((A-B_)**2).mean())),1),"pick pct",round(float((T<T[np.argmin(S)]).mean()),2)))
    return room,cal,np.round(Le/L-1,3).tolist(),np.round(g,3).tolist(),out,round(time.time()-t)
if __name__=="__main__":
    Z=[]
    with ProcessPoolExecutor(4) as ex:
        for o in ex.map(go,[(r,c) for r in sys.argv[1].split(",") for c in (1,2)]):
            print(*o[:4],o[5],"s"); [print("   ",*x) for x in o[4]]; Z.append(dict(room=o[0],cal=o[1],dim_vs_tape=o[2],gam=o[3],**{x[0]:dict(rank_corr=x[2],spectrum_corr=x[4],rms_db=x[6],pick_pct=x[8]) for x in o[4]}))
    json.dump(Z,open(sys.argv[2],"w"),indent=0)
