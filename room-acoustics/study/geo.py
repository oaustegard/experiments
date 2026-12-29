"""One photo -> metric point map (MoGe-2 ViT-L, ONNX) -> floor, ceiling and wall planes in the room's own axes.
The focal-length and shift recovery follows microsoft/MoGe (MIT). Inputs: `python3 fetch.py inputs`."""
import numpy as np, onnxruntime as ort, sys, json, os
from PIL import Image
from scipy.optimize import least_squares
O=ort.SessionOptions(); O.intra_op_num_threads=int(os.environ.get("T","3")); S=None
def infer(path,fov=None,size=700,tokens=2500):
    global S
    if S is None: S=ort.InferenceSession("model/model.onnx",O,providers=["CPUExecutionProvider"])
    im=Image.open(path).convert("RGB"); im.thumbnail((size,size)); x=np.asarray(im,np.float32)/255; h,w=x.shape[:2]
    p,n,m,s=S.run(["points","normal","mask","metric_scale"],{"image":x.transpose(2,0,1)[None],"num_tokens":np.array(tokens,np.int64)})
    p=p[0].astype(float); n=n[0]; m=m[0]>.5; s=float(np.ravel(s)[0]); a=w/h; D=np.hypot(a,1)
    u=np.linspace(-a/D*(w-1)/w,a/D*(w-1)/w,w); v=np.linspace(-1/D*(h-1)/h,1/D*(h-1)/h,h); U,V=np.meshgrid(u,v); uv=np.stack([U,V],-1)
    iy,ix=np.linspace(0,h-1,64).astype(int),np.linspace(0,w-1,64).astype(int); q=m[np.ix_(iy,ix)]; P=p[np.ix_(iy,ix)][q]; T=uv[np.ix_(iy,ix)][q]
    def res(t,f=None):
        r=P[:,:2]/(P[:,2]+t[0])[:,None]; g=f or (r*T).sum()/(r**2).sum(); return (g*r-T).ravel(),g
    f0=a/D/np.tan(np.radians(fov)/2) if fov else None
    t=least_squares(lambda t:res(t,f0)[0],[0.],method="lm").x; g=res(t,f0)[1]; z=(p[...,2]+t[0])
    X=np.stack([U*z/g,V*z/g,z],-1)*s; return X,n,m&(z>0),dict(fov=float(2*np.degrees(np.arctan(a/D/g))),scale=s),im
def planes(X,n,m):
    P=X[m]; N=n[m]; N=N/np.linalg.norm(N,axis=1,keepdims=True); N=np.where((N*P).sum(1,keepdims=True)>0,-N,N)     # normals face the camera
    w=P[:,2]**2/np.maximum(.15,-(N*P).sum(1)/np.linalg.norm(P,axis=1)); w=np.minimum(w,np.quantile(w,.98))               # pixel -> surface area
    up=np.array([0,-1.,0])
    for _ in range(8): q=(N@up)>.93; q2=(N@up)<-.93; up=(N[q]*w[q,None]).sum(0)-(N[q2]*w[q2,None]).sum(0); up/=np.linalg.norm(up)
    e=np.cross(up,[0,0,1.]); e/=np.linalg.norm(e); g=np.cross(up,e); hz=np.abs(N@up)<.2; th=np.arctan2(N[hz]@g,N[hz]@e)
    a=np.angle((w[hz]*np.exp(4j*th)).sum())/4
    R=np.stack([np.cos(a)*e+np.sin(a)*g,-np.sin(a)*e+np.cos(a)*g,up]); Q=P@R.T; M=N@R.T; out={}; tot=w.sum()
    for ax,nm in enumerate("ABH"):
        for sg in (1,-1):
            k=(M[:,ax]*sg>.93); c=Q[k,ax]; wt=w[k]
            if wt.sum()<.01*tot: out[nm+("lo" if sg>0 else "hi")]=None; continue
            b=np.arange(c.min()-.1,c.max()+.2,.05); H,_=np.histogram(c,b,weights=wt); H=np.convolve(H,[1,2,3,2,1],"same"); good=np.where(H>.25*H.max())[0]
            i=good[0] if sg>0 else good[-1]; near=np.abs(c-(b[i]+.025))<.2; out[nm+("lo" if sg>0 else "hi")]=(round(float(np.average(c[near],weights=wt[near])),3),round(float(wt.sum()/tot),3))
    return out
if __name__=="__main__":
    fov=2*np.degrees(np.arctan(34.6/2/27.2)); R={}
    for r in sys.argv[1:]:
        X,n,m,info,im=infer(f"reports/img/{r}.jpg" if os.path.exists(f"reports/img/{r}.jpg") else f"reports/img/{r}.png"); np.savez_compressed(f"geo_{r}.npz",X=X.astype(np.float32),n=n.astype(np.float32),m=m)
        o=planes(X,n,m); R[r]=dict(info=info,planes=o); d={a:(round(o[a+"hi"][0]-o[a+"lo"][0],2) if o[a+"hi"] and o[a+"lo"] else None) for a in "ABH"}
        print(r,"fov %.0f (phone spec %.0f)"%(info["fov"],fov),"dims",d,"planes",o,flush=True)
    json.dump(R,open("../results/photo_planes.json","w"),indent=0)
