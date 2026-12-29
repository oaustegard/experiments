import numpy as np
from room import *
ROOMS={"ListeningRoom":dict(L=(4.14,7.80,2.78),S={1:(0.17,7.53,.2),2:(1.42,2.08,.2)},h="h_100",z=1.0),
       "VRLab":dict(L=(6.98,8.12,3.03),S={1:(6.65,7.93,.2),2:(5.23,3.49,.2)},h="h_100",z=1.0),
       "ProductRoom":dict(L=(9.13,12.03,2.60),S={1:(.32,.22,.2),2:(4.48,4.81,.2)},h="h_130",z=1.3),
       "RoomB":dict(L=(4.16,6.46,2.30),S={1:(1.46,1.15,.2),2:(3.49,4.14,.2)},h="h_100",z=1.0)}   # Room B's report gives no speaker positions; these come from srcpos.py
F=20*2**(np.arange(0,2.92,1/24))   # 20-150 Hz, 24 per octave
def smooth_db(P,f,F=F,frac=6):
    """power-average |H|^2 in 1/frac-octave bands centred on F. P [.., f]"""
    W=np.array([np.maximum(0,1-np.abs(np.log2(f/c))*frac) for c in F]); W/=W.sum(1,keepdims=True); return 10*np.log10(P@W.T+1e-30)
def load(room,s):
    r=ROOMS[room]; z=np.load(f"tf_{room}_s{s}_{r['h']}.npz"); f=np.arange(z['H'].shape[1])*float(z['df']); m=(f>14)&(f<200)
    frac=(z['ij']-1)/31.0; return frac,f[m],np.abs(z['H'][:,m])**2
def model(room,s,L,gam,frac,f,ppw_h=.2,fmax=150,T=.9,pts=None,srcfrac=None):
    r=ROOMS[room]; L0=np.array(r["L"]); n=np.maximum(8,np.round(L0/ppw_h)).astype(int)   # fixed cell count: smooth in L
    fs=343*np.sqrt(sum((n/np.array(L))**2))*1.002; src=np.array(r["S"][s])/L0*L; src[2]=.2
    p=np.c_[frac*np.array(L)[:2],np.full(len(frac),r["z"])]; y=sim(L,n,gam,src,p,fs,T)
    y=y-0; w=np.ones(y.shape[1]); k=len(w)//5; w[-k:]=.5+.5*np.cos(np.pi*np.arange(k)/k)
    H=tf(y*w,fs,f); return np.abs(H*(2*np.pi*f)**0)**2
