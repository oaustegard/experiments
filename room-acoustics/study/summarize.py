"""Collect every number RESULTS.md cites into results/summary.json.  python3 summarize.py OUTDIR"""
import json,sys,os,numpy as np
D=sys.argv[1]; J=lambda f:json.load(open(os.path.join(D,f)))
def block(R,arms):
    maps={}                                                    # one entry per measured map; draws of the photo error are averaged inside it
    for r in R: maps.setdefault((r["room"],3-r["cal"]),[]).append(r)
    m=lambda f:round(float(np.mean([np.mean([f(r) for r in q]) for q in maps.values()])),3)
    o=dict(maps=len(maps),cases=len(R),best=m(lambda r:r["best"]),median=m(lambda r:r["med"]),worst=m(lambda r:r["worst"]),try1=m(lambda r:r["direct1"]),try3=m(lambda r:r["direct3"]),try6=m(lambda r:r["direct6"]))
    for a in arms:
        if a not in R[0]: continue
        g=[np.mean([r["med"]-r[a]["pick"] for r in q]) for q in maps.values()]
        o[a]=dict(pick=m(lambda r:r[a]["pick"]),shortlist5=m(lambda r:r[a]["best5"]),pick_pct=m(lambda r:100*r[a]["pct"]),rank_corr=m(lambda r:r[a]["rho"]),spectrum_corr=m(lambda r:r[a]["spec"]),rms_db=m(lambda r:r[a]["rms"]),dim_err_pct=m(lambda r:100*np.abs(r[a]["dim_err"]).mean()),
                  better_than_median_maps=int(sum(x>0 for x in g)),gain_db=round(float(np.mean(g)),3),gain_sd=round(float(np.std(g,ddof=1)),3) if len(g)>1 else None)
    if "generic" in R[0]:
        d=[np.mean([r["generic"]["pick"]-r["photo"]["pick"] for r in q]) for q in maps.values()]; o["photo_vs_generic"]=dict(mean=round(float(np.mean(d)),3),sd=round(float(np.std(d,ddof=1)),3),photo_better=int(sum(x>.05 for x in d)),generic_better=int(sum(x<-.05 for x in d)))
    return o
A=["tape","generic","photo","photo2x","photo+1","photo+3"]; S=J("study.json"); B=J("study_roomB.json"); r=J("real_photos.json"); rb=J("real_photos_roomB.json"); O=J("oracle.json"); T=J("gpu_timing.json"); V=J("verify.json")
P=r["photos"]; big=[x for x in T["rows"] if x["kind"]=="big" and x["steps"]>40000][0]; bat=[x for x in T["rows"] if x["kind"]=="batch" and x["B"]==256][0]
h=np.array([p["height_err"] for p in P]); sh=np.array([p["shape_err"] for p in P if p["shape_err"] is not None])
o=dict(gpu=dict(second_256_s=round(big["ms"]/1e3,1),cells=big["cells"],steps=big["steps"],gcells_per_s=round(big["gcups"],1),ms_per_candidate_room=round(bat["ms"]/256,2),batch_ms=round(bat["ms"],1)),
  verify=dict(worst_db=round(max(V["rmsDbVsFloat64"]),1),worst_mode_pct_vs_scheme=round(max(abs(m["pctVsScheme"]) for m in V["modes"]),3),worst_mode_pct_vs_theory=round(max(abs(m["pctVsTheory"]) for m in V["modes"]),2)),
  all=block(S+B,A),tuned_room=block([x for x in S if x["room"]=="ListeningRoom"],A),untuned_three=block([x for x in S if x["room"]!="ListeningRoom"]+B,A),roomB=block(B,A),
  real_all=block(r["runs"]+rb["runs"],A),
  photos=dict(n=len(P),height_err_rms_pct=round(100*float(np.sqrt((h**2).mean())),1),height_err_min_pct=round(100*float(h.min()),1),height_err_max_pct=round(100*float(h.max()),1),shape_err_pct=[round(100*float(x),1) for x in sh],by_photo={p["photo"]:dict(height_err_pct=round(100*p["height_err"],1),width_err_pct=None if p["width_err"] is None else round(100*p["width_err"],1)) for p in P}),
  oracle=dict(rank_corr=[x["fit40"]["rank_corr"] for x in O],spectrum_corr=[x["fit40"]["spectrum_corr"] for x in O],mean_spectrum=round(float(np.mean([x["fit40"]["spectrum_corr"] for x in O])),2),mean_rank=round(float(np.mean([x["fit40"]["rank_corr"] for x in O])),2)),figure=J("figure.json"))
json.dump(o,open(os.path.join(D,"summary.json"),"w"),indent=1); print(json.dumps(o,indent=1))
