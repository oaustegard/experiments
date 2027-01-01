import numpy as np, soundfile as sf, sys, matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from scipy.signal import spectrogram
O="/home/user/experiments/all-the-stops/run/sound/out/"; names=sys.argv[2:]
fig,ax=plt.subplots(len(names),1,figsize=(15,4.2*len(names)),squeeze=False)
for a,n in zip(ax[:,0],names):
    x,sr=sf.read(O+n+".wav"); x=x[:int(25*sr),0]
    f,t,S=spectrogram(x,sr,nperseg=4096,noverlap=3584); S=10*np.log10(S+1e-16); m=S.max()
    a.pcolormesh(t,f[1:],S[1:],vmin=m-85,vmax=m,cmap="magma",rasterized=True); a.set_yscale("log"); a.set_ylim(30,20000); a.set_title(n)
plt.tight_layout(); plt.savefig(sys.argv[1],dpi=60)
