"""Soundtrack for the raven zoom. Everything is periodic over the film, so the audio loops with the picture.
usage: score.py T out.wav"""
import sys, numpy as np, wave, scipy.fft as sf
sf.set_global_backend('scipy')
_w=dict(workers=4)
T=float(sys.argv[1]); LV=3; SR=48000; n=int(round(T*LV*SR)); t=np.arange(n)/SR; D=T*LV
S=1000.; G0=.36; lnS=np.log(S); rng=np.random.default_rng(7)
z=t/T; f=z%1
# wingbeat phase, the same integral as PHI in film.js
lg=np.linspace(np.log(1e6),np.log(1e-8),200001); g=np.exp(lg)
om=2*np.pi*.72*(g/.4)**-.16/(1+(g/1.2)**1.6)
P=np.concatenate([[0],np.cumsum((om[1:]+om[:-1])/2*-(np.diff(lg)))])*T/lnS
def lev(k):                       # raven k zoom levels out from the one at the start of the current level
    l=np.log(G0)+lnS*(k-f); return np.exp(l), np.interp(-l,-lg,P)
def cfilt(x,H): return sf.irfft(sf.rfft(x.astype(np.float32),**_w)*H.astype(np.float32),n,**_w).astype(np.float64)
fr=np.fft.rfftfreq(n,1/SR)
def band(lo,hi,s=.35): 
    l=np.log2(np.maximum(fr,1e-3)); return 1/(1+np.exp(-(l-np.log2(lo))/s*4))/(1+np.exp((l-np.log2(hi))/s*4))
def noise(): return rng.standard_normal(n)
def smooth(x,sec): 
    w=np.exp(-.5*(fr*sec*2*np.pi/2.5)**2); return cfilt(x,w)
L=np.zeros(n); R=np.zeros(n); wet=np.zeros((2,n))
# loudness arc of a level: open and quiet after the reveal, filling as the flock thickens, held back just before it closes
breath=np.interp(f,[0,.10,.35,.62,.80,.885,.91,1],[.80,.55,.62,.95,1.0,.50,1.05,.80]); breath=smooth(breath,.35)
import os
A0,F0,C0=45.0,45.0*2**(-4/12),45.0*2**(3/12)
VAR=os.environ.get('CHORD','D'); PAD=os.environ.get('PAD')
maj=[(0,1.),(7,.55),(16,.38)]; mnr=[(0,1.),(7,.55),(15,.38)]
CH={'A':[[(0,1.),(7.02,.55),(15.0,.38),(14.0,.22)]]*3,'B':[mnr]*3,'C':[[(0,1.),(7,.55),(14,.38)]]*3,'D':[maj,maj,mnr]}[VAR]
# 1. falling chords: octave-spaced partials under a fixed loudness bell, two octaves down per level
root=[45.0,45.0*2**(-4/12),45.0*2**(3/12)]        # one root per level: A, F, C
if VAR=='D': root=[F0,C0,A0]
for lv in range(LV):
    d=(z-lv+LV/2)%LV-LV/2                          # distance from this level's middle, wrapped
    w=smooth((np.abs(d-.42)<.5).astype(float),1.6)
    for iv,a in CH[lv]:
        for k in range(9):
            o=(k-2*z)%9                            # octave index falls and wraps where the bell is silent
            fq=root[lv]*2**(iv/12)*2**o/2
            amp=a*np.exp(-.5*((o-3.1)/1.55)**2)*np.clip(np.minimum(o,9-o)*4,0,1)
            for ch,det in ((0,-1.6),(1,1.9)):
                # integrate the frequency; a wrap in o happens at zero amplitude
                ph=2*np.pi*np.cumsum(fq*2**(det/1200))/SR+k*1.7+iv
                y=(np.sin(ph)+.28*np.sin(2*ph)+.10*np.sin(3*ph))*amp*w
                trem=(1+.18*np.sin(2*np.pi*np.round(D*(.11+.017*k))/D*t+k*2.1+ch))*breath
                if ch==0: L+=.050*y*trem
                else: R+=.050*y*trem
wet[0]+=.6*L; wet[1]+=.6*R
if PAD:
    import soundfile; x=np.stack([L,R],1); soundfile.write(sys.argv[2],x/np.abs(x).max()*.8,SR); sys.exit()
# 2. wingbeats of the ravens at the centre of the frame, at three sizes at once
for k,pan in ((0,0.),(1,0.)):
    gk,ph=lev(k); size=np.clip(gk,1e-6,1e6)
    loud=np.exp(-.5*((np.log(size)-np.log(.55))/1.15)**2)
    beat=np.maximum(0,np.sin(ph))**2.2+.30*np.maximum(0,-np.sin(ph))**4
    low=cfilt(noise(),band(38,150)); mid=cfilt(noise(),band(170,900)); air=cfilt(noise(),band(900,4200))
    big=np.clip((np.log(size)-np.log(.15))/2.2,0,1)
    e=loud*beat
    for ch in (0,1):
        x=e*((.9*big+.3)*low/low.std()*.16+mid/mid.std()*.085*(1.1-.5*big)+cfilt(noise(),band(900,4200))/air.std()*.030)
        (L if ch==0 else R)[:]+=x; wet[ch]+=.5*x
# 3. the flock: many small wings, loudest while we are among them
g1,_=lev(1); lgg=np.log(g1)
inside=smooth(np.exp(-.5*((lgg-np.log(14))/1.7)**2),.5)
for ch in (0,1):
    y=np.zeros(n)
    for j in range(26):
        rate=rng.uniform(5,11); gate=np.maximum(0,np.sin(2*np.pi*np.round(rate*D)/D*t+rng.uniform(0,6.3)))**3
        c=rng.uniform(1400,6500); src=cfilt(noise(),band(c/1.35,c*1.35)); src/=src.std()
        pres=np.maximum(0,smooth(noise(),.8)); pres/=pres.max(); y+=src*gate*pres
    y/=y.std(); (L if ch==0 else R)[:]+=.050*inside*y; wet[ch]+=.022*inside*y
    wind=cfilt(noise(),band(180,1300)); wind/=wind.std(); sw=1+.5*smooth(noise(),1.5)/smooth(noise(),1.5).std()*.5
    (L if ch==0 else R)[:]+=.016*wind*np.clip(sw,.2,2)
# 4. the shape closing: a rising swell into a low hit when the flock becomes a raven
def add(sig,at,gain,ch=None,w=.7):
    i=(int(at*SR)+np.arange(len(sig)))%n
    for c,B in ((0,L),(1,R)):
        k=gain if ch is None else gain*(1-ch if c==0 else ch)*2
        np.add.at(B,i,k*sig); np.add.at(wet[c],i,w*k*sig)
for lv in range(LV):
    hit=(lv+.905)*T; m=int(5*SR); tt=np.arange(m)/SR
    x=rng.standard_normal(m); X=np.fft.rfft(x); q=np.fft.rfftfreq(m,1/SR); X*=np.exp(-.5*((np.log2(np.maximum(q,1))-8.6)/1.0)**2); x=np.fft.irfft(X,m); x/=x.std()
    add(x*(tt/5)**3.5*np.clip((5-tt)/.05,0,1),hit-5,.055,None,.8)
    b=int(4*SR); tb=np.arange(b)/SR; fq=root[(lv+1)%LV]*(1+.5*np.exp(-tb*9)); boom=np.sin(2*np.pi*np.cumsum(fq)/SR)*np.exp(-tb*1.25)*np.clip(tb/.012,0,1)
    add(boom,hit,.30,None,.35)
# 5. a few distant croaks
def croak(f0,dur):
    m=int(dur*SR); tt=np.arange(m)/SR; env=np.clip(tt/.03,0,1)*np.clip((dur-tt)/.09,0,1)
    fq=f0*(1+.10*np.sin(np.pi*tt/dur)-.12*tt/dur)*(1+.02*np.sin(2*np.pi*31*tt)); ph=np.cumsum(fq)/SR
    x=(ph%1<.22).astype(float)-.22+.10*rng.standard_normal(m); X=np.fft.rfft(x*env); q=np.fft.rfftfreq(m,1/SR)
    H=sum(a*np.exp(-.5*((q-c)/bw)**2) for c,bw,a in ((760,130,.7),(1280,190,1.),(2350,330,.40))); y=np.fft.irfft(X*H,m); return y/np.abs(y).max()
for lv in range(LV):
    for dz,p,f0,gn in ((.035,.30,208,.050),(.058,.33,198,.044),(.17,.74,232,.022),(.965,.62,176,.030)): add(croak(f0,.36),(lv+dz)*T,gn,p,3.)
# reverb: 4 s of decaying noise, convolved circularly
m=int(4.5*SR); tt=np.arange(m)/SR
for c,B in ((0,L),(1,R)):
    ir=np.zeros(n); ir[:m]=rng.standard_normal(m)*np.exp(-tt*1.7)*np.clip(tt/.02,0,1); H=np.fft.rfft(ir)*band(120,5200); H/=np.sqrt(np.mean(np.abs(H[:len(H)//4])**2)); B+=.42*np.fft.irfft(np.fft.rfft(wet[c])*H,n)
x=np.stack([L,R],1); x-=x.mean(0); x/=np.sqrt(np.mean(x**2)); x=np.tanh(x*.115/.9)*.9
pk=np.abs(x).max(); print('peak',pk,'rms dB',20*np.log10(np.sqrt(np.mean(x**2))),'seam jump',np.abs(x[0]-x[-1]).max(),'step p50/p99.9',np.percentile(np.abs(np.diff(x[::1],axis=0)),[50,99.9]))
r=(np.clip(x,-.98,.98)*32767).astype('<i2')
with wave.open(sys.argv[2],'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(r.tobytes())
