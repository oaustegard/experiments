# rigid box: modes from the simulation against f = c/2 sqrt(sum (n/L)^2); lossy box: decay time against theory; reciprocity
import numpy as np,time; from room import *
L=(4.14,7.80,2.78); n=(34,64,23); fs=6000; t=time.time()
y=sim(L,n,[1e-4]*6,(0.3,0.4,0.3),[(4.0,7.5,2.6)],fs,4.0); el=time.time()-t; print("Mcell/s",np.prod(n)*4*fs/el/1e6)
f=np.arange(15,130,0.02); H=np.abs(tf(y*np.hanning(2*y.shape[1])[y.shape[1]:],fs,f))[0]
pk=[f[i] for i in range(1,len(f)-1) if H[i]>H[i-1] and H[i]>H[i+1] and H[i]>H.max()*.005]
th=sorted(171.5*np.sqrt((a/L[0])**2+(b/L[1])**2+(c/L[2])**2) for a in range(7) for b in range(7) for c in range(7) if a+b+c)
print("err% first 12:",[round(100*(min(pk,key=lambda p:abs(p-q))-q)/q,3) for q in th[:12]])
a=sim(L,n,[.05]*6,(0.5,1.,0.3),[(3.1,6.2,1.1)],fs,.6); b=sim(L,n,[.05]*6,(3.1,6.2,1.1),[(0.5,1.,0.3)],fs,.6); print("reciprocity rel err",np.abs(a-b).max()/np.abs(a).max())
