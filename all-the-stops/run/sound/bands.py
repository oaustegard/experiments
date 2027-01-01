import numpy as np, soundfile as sf, sys
O="/home/user/experiments/all-the-stops/run/sound/out/"
for n in sys.argv[1:]:
    x,sr=sf.read(O+n+".wav"); S=np.abs(np.fft.rfft(x,axis=0))**2; S=S.sum(1); f=np.fft.rfftfreq(len(x),1/sr)
    b=[10*np.log10(S[(f>=c/2**.5)&(f<c*2**.5)].sum()+1e-20) for c in (31.5,63,125,250,500,1000,2000,4000,8000,16000)]; m=max(b)
    aw=f**4*12194**2/((f*f+20.6**2)*np.sqrt((f*f+107.7**2)*(f*f+737.9**2))*(f*f+12194**2)+1e-9); ra=10*np.log10((S*(aw*1.2589)**2).sum()/(len(x)**2)) 
    w=int(.4*sr); k=len(x)//w; p=10*np.log10((x[:k*w]**2).reshape(k,w,2).mean((1,2))+1e-12)
    print(f"{n:12s} pk {np.abs(x).max():.2f} rms95 {np.percentile(p,95):6.1f} rms50 {np.median(p):6.1f} A {ra:6.1f} dc {abs(x.mean(0)).max():.1e} LR-corr {np.corrcoef(x.T)[0,1]:.2f} bands"," ".join("%d"%(v-m) for v in b))
