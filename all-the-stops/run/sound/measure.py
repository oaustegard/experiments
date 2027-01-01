import numpy as np, soundfile as sf, sys, math, subprocess, json
O="/home/user/experiments/all-the-stops/run/sound/out/"
pipes=json.loads(subprocess.check_output(["node","--input-type=module","-e","import {PIPES} from '/home/user/experiments/all-the-stops/web/stops.js';console.log(JSON.stringify(PIPES))"]))
F={(p["stop"],p["key"],p["rank"]):p["freq"] for p in pipes}
def pitch(x,sr,f0):
    # phase advance of harmonic 1 between two windows
    n=int(.25*sr); w=np.hanning(n); t=np.arange(n)/sr
    h=1
    z=[np.sum(x[a:a+n]*w*np.exp(-2j*np.pi*f0*(np.arange(a,a+n)/sr))) for a in (0,int(.02*sr),int(.3*sr))]
    return f0+np.angle(z[2]/z[0])/(2*np.pi*.3)
for fam,stop,keys in [("principal","hw-princ8",(36,48,60,72,84)),("stopped","ow-ged8",(36,48,60,72,84)),("chimney","hw-rohr8",(36,48,60,72,84)),("quintadena","ow-quint8",(36,48,60,72,84)),("taper","ow-gems2",(36,48,60,72,84)),("trumpet","hw-tromp8",(36,48,60,72,84)),("krummhorn","ow-krumm8",(36,48,60,72,84)),("posaune","pd-pos16",(36,43,48,55,60)),("pprinc16","pd-princ16",(36,43,48,55,60))]:
    x,sr=sf.read(O+"dry_"+fam+".wav"); x=x.sum(1); print("==",fam,stop)
    for i,k in enumerate(keys):
        a=int((.1+1.2*i+.35)*sr); s=x[a:a+int(.6*sr)]; f0=F[stop,k,0]; f=pitch(s,sr,f0)
        H=[]
        t=np.arange(len(s))/sr; w=np.hanning(len(s)); w/=w.sum()
        for h in range(1,min(41,int(20000/f)+1)): H.append(20*np.log10(2*abs(np.sum(s*w*np.exp(-2j*np.pi*h*f*t)))+1e-9))
        H=np.array(H); r=20*np.log10(s.std()); top=H.max()
        on=x[int((.1+1.2*i)*sr):]; hp=lambda f:0
        # 90% rise of smoothed power
        p=np.convolve(on[:int(.5*sr)]**2,np.ones(int(sr/f0))/int(sr/f0),"same"); t90=np.argmax(p>.7*np.median(p[int(.3*sr):]))/sr*1e3
        cf=np.abs(s).max()/s.std()
        print(f" key{k} f={f0:7.1f} err={1200*math.log2(f/f0):+.2f}c rms={r:6.1f} t90={t90:4.0f}ms crest={cf:.1f} H:"," ".join("%d"%v for v in (H-H[0])[:14]), " n>-50:",int((H>top-50).sum()))
