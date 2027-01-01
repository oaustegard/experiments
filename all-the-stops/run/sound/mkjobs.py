import json
T=["hw-princ8","hw-oct4","hw-quint","hw-oct2","hw-mix","hw-tromp8","ow-ged8","ow-princ4","ow-nasat","ow-gems2","ow-sesq","ow-cymb","ow-krumm8","pd-princ16","pd-sub16","pd-oct8","pd-chor4","pd-pos16","pd-tromp8","couple","hw-rohr8","hw-bord16","ow-quint8"]
def ch(t,d,ks,div): return [[t,"on",div,k] for k in ks]+[[t+d,"off",div,k] for k in ks]
G=[([55,59,62,67],43),([52,60,64,67],36),([54,57,62,69],38),([55,62,67,71],43)]
def prog(): 
    e=[]
    for i,(m,p) in enumerate(G): e+=ch(.2+i*1.2,1.1,m,1)+ch(.2+i*1.2,1.1,[p],0)
    return e
J=[dict(name="soft",seconds=9,stops=["hw-rohr8"],events=prog()),
 dict(name="soft_ow",seconds=9,stops=["ow-ged8","pd-sub16","couple"],events=prog()),
 dict(name="princ",seconds=9,stops=["hw-princ8","hw-oct4","pd-princ16","pd-oct8"],events=prog()),
 dict(name="plenum",seconds=9,stops=["hw-princ8","hw-oct4","hw-oct2","hw-quint","hw-mix","pd-princ16","pd-oct8","pd-pos16"],events=prog()),
 dict(name="tutti",seconds=9,stops=T+["zimbel"],events=prog()),
 dict(name="tutti_bench",seconds=9,seat="bench",stops=T,events=prog()),
 dict(name="tutti10",seconds=10,stops=T,events=ch(.2,8,[43,50,55,59,62,67,71,74],1)+ch(.2,8,[31+12,38],0)),
 dict(name="bell",seconds=14,events=[[.2,"bell",1]]),
 dict(name="star_clack",seconds=6,stops=["zimbel"],events=[[3.5,"stop","zimbel",False],[4.5,"clack",1],[5,"clack",0]]),
]
fam=dict(principal="hw-princ8",stopped="ow-ged8",chimney="hw-rohr8",quintadena="ow-quint8",taper="ow-gems2",trumpet="hw-tromp8",krummhorn="ow-krumm8")
for f,s in fam.items():
    d=2 if s[:2]=="ow" else 1; ev=[]
    for i,k in enumerate([36,48,60,72,84]): ev+=ch(.1+i*1.2,1,[k],d)
    J.append(dict(name="dry_"+f,seconds=6.5,tap="dry",stops=[s],events=ev))
ev=[]
for i,k in enumerate([36,43,48,55,60]): ev+=ch(.1+i*1.2,1,[k],0)
J.append(dict(name="dry_posaune",seconds=6.5,tap="dry",stops=["pd-pos16"],events=ev))
J.append(dict(name="dry_pprinc16",seconds=6.5,tap="dry",stops=["pd-princ16"],events=ev))
json.dump(J,open("/home/user/experiments/all-the-stops/run/sound/jobs.json","w"))
