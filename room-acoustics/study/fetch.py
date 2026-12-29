"""Read parts of the 39 GB ISOBEL archive (Zenodo 4501339, CC BY 4.0) by byte range.
  python3 fetch.py "Listening Room" ListeningRoom h_100 1    one source's 32x32 grid -> tf_*.npz (0-1000 Hz complex spectra)
  python3 fetch.py inputs                                    room reports with their photos, and the MoGe-2 weights (1.3 GB, non-commercial licence)"""
import isobel_zip as rzip,struct,zlib,io,re,sys,time,numpy as np,concurrent.futures as cf
from scipy.io import loadmat
if sys.argv[1]=="inputs":
    import os,subprocess,urllib.request
    os.makedirs("reports/img",exist_ok=True); os.makedirs("model",exist_ok=True)
    for e in rzip.index():
        if e[0].endswith(".pdf"):
            p="reports/"+e[0].split("/")[-1]; open(p,"wb").write(rzip.read(e)); subprocess.run(["pdfimages","-all",p,"reports/img/"+e[0].split("/")[1].split("_")[0]],check=True)
    urllib.request.urlretrieve("https://huggingface.co/ShaderError/perspectra-moge-2-vitl-normal-onnx/resolve/main/model.onnx","model/model.onnx"); sys.exit()
room,pre,h,src=sys.argv[1:5]; ix=rzip.index(); d=f"{room}/{pre}_SoundField_IRs/source_{src}/{h}/"
E=sorted([e for e in ix if e[0].startswith(d) and e[0].endswith('.mat')],key=lambda e:e[4])
# group into contiguous ranges of <=24 MB
G=[];cur=[]
for e in E:
    if cur and (e[4]+e[2]-cur[0][4]>24e6): G.append(cur);cur=[]
    cur.append(e)
G.append(cur)
def grp(g):
    a=g[0][4]; b=g[-1][4]+g[-1][2]+400; B=rzip.rng(a,b); out=[]
    for n,m,cs,us,lo in g:
        p=lo-a; nl,el=struct.unpack("<HH",B[p+26:p+30]); z=B[p+30+nl+el:p+30+nl+el+cs]
        x=loadmat(io.BytesIO(zlib.decompress(z,-15) if m==8 else z))['ImpulseResponse'].ravel()
        i,j=map(int,re.search(r'idxX_(\d+)_idxY_(\d+)',n).groups()); out.append((i,j,np.fft.rfft(x)[:1366].astype(np.complex64)))
    return out
t=time.time(); R=[]
with cf.ThreadPoolExecutor(3) as ex:
    for r in ex.map(grp,G): R+=r
R.sort(key=lambda r:r[:2]); np.savez(f"tf_{pre}_s{src}_{h}.npz",ij=np.array([r[:2] for r in R]),H=np.array([r[2] for r in R]),df=48000/65536)
print(d,len(R),"IRs,",len(G),"ranges",round(time.time()-t),"s")
