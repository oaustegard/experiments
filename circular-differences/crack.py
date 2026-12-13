"""Crack growth under a repeated block of stress setpoints: Paris law + Wheeler retardation.
Every ordering of the levels (min fixed first = rotation classes, both orientations) simulated in parallel."""
import itertools, sys, numpy as np
from rain import rainflow_cyclic
from check import star

Y=1.12; SY=350.0; C=1e-9; MEXP=3.0; A0=1e-3; AC=20e-3   # MPa, m

def excursions(p):
    seq=list(p)+[p[0]]
    tp=[seq[0]]
    for v in seq[1:]:
        if v==tp[-1]: continue
        if len(tp)>=2 and (tp[-1]-tp[-2])*(v-tp[-1])>0: tp[-1]=v
        else: tp.append(v)
    # seq starts at global min, so tp alternates valley, peak, valley, ...
    return [(tp[i],tp[i+1]) for i in range(0,len(tp)-1,2)]

def simulate(perms, levels, p_wheeler, max_blocks=200000):
    E=[excursions(p) for p in perms]; L=max(map(len,E)); P=len(perms)
    V=np.zeros((P,L)); Pk=np.zeros((P,L)); mask=np.zeros((P,L),bool)
    for i,e in enumerate(E):
        for j,(v,pk) in enumerate(e): V[i,j]=v; Pk[i,j]=pk; mask[i,j]=True
    a=np.full(P,A0); bound=np.zeros(P); life=np.full(P,np.nan); alive=np.ones(P,bool)
    for blk in range(1,max_blocks+1):
        for j in range(L):
            sq=Y*np.sqrt(np.pi*a)
            Kmax=Pk[:,j]*sq; dK=(Pk[:,j]-V[:,j])*sq
            r=(Kmax/SY)**2/(2*np.pi)
            inside=(a+r<bound)
            if p_wheeler>0:
                phi=np.where(inside,(r/np.maximum(bound-a,1e-30))**p_wheeler,1.0)
            else: phi=np.ones(P)
            bound=np.where(inside|~mask[:,j],bound,a+r)
            a=a+np.where(mask[:,j]&alive,phi*C*dK**MEXP,0.0)
        newly=alive&(a>=AC); life[newly]=blk; alive&=~newly
        if not alive.any(): break
    return life

if __name__=="__main__":
    levels=[float(v) for v in sys.argv[1].split(",")]
    x=sorted(levels)
    perms=[[x[0]]+list(q) for q in itertools.permutations(x[1:])]
    s=[float(v) for v in star(levels)] if False else None
    # star with float labels: rebuild via ranks
    from check import tour_ranks
    xd=sorted(levels,reverse=True); s=[xd[r-1] for r in tour_ranks(len(levels))]
    i=s.index(min(s)); s=s[i:]+s[:i]
    sid=perms.index(s); srev=perms.index([s[0]]+s[1:][::-1])
    rf=[sum(r**3 for r in rainflow_cyclic(p)) for p in perms]; rfmax=max(rf)
    tied=np.array([v==rfmax for v in rf])
    print(f"levels={levels}  orders={len(perms)}  max-rainflow ties={tied.sum()}")
    import json,os; res={"levels":levels,"orders":len(perms),"rainflow_ties":int(tied.sum()),"by_p":{}}
    for pw in (0.0,0.5,1.5,3.0):
        life=simulate(perms,levels,pw)
        rank=(life<life[sid]).sum()+1
        print(f" Wheeler p={pw}: tour life={life[sid]:.0f} (rev {life[srev]:.0f}) blocks | rank {rank}/{len(perms)} (1=shortest) | "
              f"min over all={np.nanmin(life):.0f}, median={np.nanmedian(life):.0f} | among rainflow-ties: min={np.nanmin(life[tied]):.0f} max={np.nanmax(life[tied]):.0f}; "
              f"shortest order: {[int(v) for v in perms[int(np.nanargmin(life))]]}", flush=True)
        res["by_p"][str(pw)]={"tour":float(life[sid]),"tour_rev":float(life[srev]),"rank":int(rank),"min":float(np.nanmin(life)),"median":float(np.nanmedian(life)),"ties_min":float(np.nanmin(life[tied])),"ties_max":float(np.nanmax(life[tied])),"tour_over_min":round(float(life[sid]/np.nanmin(life)),3),"worst_order":[float(v) for v in perms[int(np.nanargmin(life))]]}
    os.makedirs("results",exist_ok=True); json.dump(res,open(f"results/crack_{sys.argv[2]}.json","w"),indent=1)
