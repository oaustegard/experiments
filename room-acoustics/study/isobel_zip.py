import urllib.request, struct, zlib, pickle, os, sys, time
URL="https://zenodo.org/api/records/4501339/files/ISOBEL_SF_Dataset.zip/content"; SIZE=39177489615
def rng(a,b,tries=5):
    for t in range(tries):
        try:
            r=urllib.request.urlopen(urllib.request.Request(URL,headers={"Range":f"bytes={a}-{b}"}),timeout=60)
            assert r.status==206,r.status
            return r.read()
        except Exception as e:
            err=e; time.sleep(2*(t+1))
    raise err
def index():
    if os.path.exists("index.pkl"): return pickle.load(open("index.pkl","rb"))
    tail=rng(SIZE-65536-100,SIZE-1); i=tail.rfind(b"PK\x06\x06"); z=tail[i:]
    n,size,off=struct.unpack("<QQQ",z[32:56]); cd=rng(off,off+size-1); out=[];p=0
    while p<len(cd) and cd[p:p+4]==b"PK\x01\x02":
        m,=struct.unpack("<H",cd[p+10:p+12]); cs,us=struct.unpack("<II",cd[p+20:p+28]); nl,el,cl=struct.unpack("<HHH",cd[p+28:p+34]); lo,=struct.unpack("<I",cd[p+42:p+46])
        name=cd[p+46:p+46+nl].decode("utf8","replace"); ex=cd[p+46+nl:p+46+nl+el]; q=0
        while q<len(ex):
            h,l=struct.unpack("<HH",ex[q:q+4]); d=ex[q+4:q+4+l]; k=0
            if h==1:
                if us==0xffffffff: us,=struct.unpack("<Q",d[k:k+8]);k+=8
                if cs==0xffffffff: cs,=struct.unpack("<Q",d[k:k+8]);k+=8
                if lo==0xffffffff: lo,=struct.unpack("<Q",d[k:k+8])
            q+=4+l
        out.append((name,m,cs,us,lo)); p+=46+nl+el+cl
    pickle.dump(out,open("index.pkl","wb")); return out
def read(e):
    name,m,cs,us,lo=e; b=rng(lo,lo+30+len(name.encode())+200+cs); nl,el=struct.unpack("<HH",b[26:30]); d=b[30+nl+el:30+nl+el+cs]
    return zlib.decompress(d,-15) if m==8 else d
