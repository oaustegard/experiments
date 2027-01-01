import numpy as np, soundfile as sf
from scipy.signal import butter,sosfilt
O="/home/user/experiments/all-the-stops/run/sound/out/"
for n in("ir_nave","ir_bench"):
    x,sr=sf.read(O+n+".wav"); 
    for b in(125,250,500,1000,2000,4000,8000):
        y=sosfilt(butter(4,[b/2**.5,min(b*2**.5,sr*.49)],"band",fs=sr,output="sos"),x,axis=0); e=(y**2).sum(1); edc=10*np.log10(np.cumsum(e[::-1])[::-1]/e.sum()+1e-15); t=np.arange(len(e))/sr
        i=(edc<-5)&(edc>-35); T=-60/np.polyfit(t[i],edc[i],1)[0]; i=(edc<0)&(edc>-10); ED=-60/np.polyfit(t[i],edc[i],1)[0]
        # smoothness: dB std of 50 ms energies around a smooth line from .3 to 2 s; strongest repetition in the envelope
        w=int(.02*sr); k=int(min(2.5,T*.7)*sr)//w; q=10*np.log10(e[:k*w].reshape(k,w).sum(1)+1e-20)[10:]; r=q-np.polyval(np.polyfit(range(len(q)),q,3),range(len(q))); ac=np.correlate(r,r,"full")[len(r)+1:len(r)+15]/(r@r)
        c=np.corrcoef(y[:,0],y[:,1])[0,1]
        print(n,b,f"RT60 {T:.2f} EDT {ED:.2f} ripple {r.std():.2f} dB maxAC {ac.max():.2f} ear corr {c:.2f}")
    e=(x**2).sum(1); print(" energy",e.sum()," <80ms %.2f"%(e[:int(.08*sr)].sum()/e.sum()), "last 50ms %.1e"%np.abs(x[-int(.05*sr):]).max(), "peak/rms tail kurt", np.mean(x[sr:2*sr]**4)/np.mean(x[sr:2*sr]**2)**2)
