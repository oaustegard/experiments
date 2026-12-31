import sys,numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G
W,H=int(sys.argv[1]),int(sys.argv[2]);a=np.fromfile(sys.argv[3],'f4').reshape(H,W,3);ex=float(sys.argv[5])
b=sum(w*G(a,(s*H/1000,s*H/1000,0)) for w,s in((.05,4),(.035,18),(.025,70)))
a=(a*.89+b)*ex
M=np.array([[.842479,.0784336,.0792237],[.0423283,.878469,.0791661],[.0423757,.0784336,.879142]])  # AgX
x=np.clip((np.log2(np.maximum(a@M.T,1e-10))+12.47393)/16.5,0,1)
y=15.5*x**6-40.14*x**5+31.96*x**4-6.868*x**3+.4298*x**2+.1191*x-.00232
y=np.maximum(y,0)**1.18;l=(y@[.2126,.7152,.0722])[...,None];y=l+(y-l)*1.35
y=np.clip(y@np.linalg.inv(M).T,0,1)
Image.fromarray((y*255+.5).astype('u1')).save(sys.argv[4])
