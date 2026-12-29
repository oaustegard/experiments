"""Placement maps for one case, fixed before looking: the first room not used for tuning, its in-room source as the listener, its first photo."""
from study import *; import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from matplotlib.colors import LinearSegmentedColormap; from real import scales
room,ev,cal="VRLab",2,1; L=np.array(ROOMS[room]["L"]); fac=np.array([z for z in scales() if z["photo"]=="VRLab-000"][0]["factor"]); g0=np.array([.03]*3); L0=L*fac
fr,f,P=data(room,ev); frc,fc,Pc=data(room,cal); rng=np.random.default_rng(0); dc=np.minimum(frc*L[:2],(1-frc)*L[:2]).min(1); mic=rng.choice(np.where(dc>.5)[0],3,replace=False)
est={"From the tape measure":(L,g0),"From one photo":(L0,g0),"One photo + 3 mic positions":fit(room,cal,frc[mic]+rng.normal(size=(3,2))*.07/L[:2],fc,Pc[mic],L0,*PH)}
maps={"Measured":score(P,f)}
for k,(Le,g) in est.items(): maps[k]=score(model(room,ev,Le,[g[0],g[0],g[1],g[1],g[2],g[2]],fr,f,ppw_h=HR[room],T=.8),f)
S=np.array(ROOMS[room]["S"][ev][:2]); d=np.minimum(fr*L[:2],(1-fr)*L[:2]).min(1); cand=np.where((d>.12)&(d<.9)&(np.hypot(*((fr*L[:2]-S).T))>1))[0]; T=maps["Measured"]
cm=LinearSegmentedColormap.from_list("b",["#cce3fd","#9dc8f7","#6aabf1","#338ced","#2370cd","#1757ac","#0e3d7e"]); ink,mut,sur="#0b0b0b","#52514e","#fcfcfb"
plt.rcParams.update({"font.family":"DejaVu Sans","font.size":10,"text.color":ink,"axes.labelcolor":mut,"xtick.color":mut,"ytick.color":mut})
F_,ax=plt.subplots(1,4,figsize=(13,4.7),facecolor=sur,sharey=True); out={}
xi=np.round(fr*31).astype(int); vmin,vmax=np.quantile(T,[.02,.98])
for a,(k,M) in zip(ax,maps.items()):
    G=np.full((32,32),np.nan); G[xi[:,1],xi[:,0]]=M; a.set_facecolor("#efefef")
    im=a.imshow(G,origin="lower",extent=(-L[0]/62,L[0]*63/62,-L[1]/62,L[1]*63/62),cmap=cm,vmin=vmin,vmax=vmax,interpolation="nearest",aspect="equal")
    p=cand[np.argmin(M[cand])]; a.plot(*(fr[p]*L[:2]),"o",ms=13,mfc="none",mec="white",mew=4.5,clip_on=False,zorder=5); a.plot(*(fr[p]*L[:2]),"o",ms=13,mfc="none",mec=ink,mew=2,clip_on=False,zorder=6); a.plot(*S,"^",ms=9,mfc="white",mec=ink,mew=1.5)
    out[k]=dict(pick_measured_db=round(float(T[p]),2),pct=round(100*float((T[cand]<T[p]).mean()),1),rank_corr=round(float(spearmanr(M[cand],T[cand])[0]),2))
    a.set_title(k,fontsize=11,loc="left",color=ink); a.set_xlabel(f"Circled spot measures {T[p]:.1f} dB",color=ink,labelpad=6); a.set_xticks([0,2,4,6]); a.tick_params(length=0)
    for s in a.spines.values(): s.set_visible(False)
ax[0].set_ylabel("metres")
F_.suptitle("How uneven the bass is at the listener (triangle) for a speaker at each spot, 30–150 Hz",x=.05,ha="left",fontsize=13,y=.975); F_.subplots_adjust(left=.05,right=.9,top=.84,bottom=.13,wspace=.08)
c=F_.colorbar(im,cax=F_.add_axes([.92,.19,.012,.58])); c.outline.set_visible(False); c.ax.tick_params(length=0); c.set_label("dB of unevenness (lighter is better)",color=mut)
F_.savefig("../results/placement_maps.png",dpi=160,facecolor=sur); out["measured_range"]=dict(best=round(float(T[cand].min()),2),median=round(float(np.median(T[cand])),2),worst=round(float(T[cand].max()),2)); json.dump(out,open("../results/figure.json","w"),indent=1); print(json.dumps(out,indent=1))
