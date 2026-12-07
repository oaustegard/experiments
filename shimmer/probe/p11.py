import gzip
import json

import numpy as np
from lib import *

docs=load_docs(); nd=len(docs); qw=M.query_weights
# ---------- (a) label scoring: query-dot vs soft-AND, on multiword labels; relevance = phrase literally in title/headings (aboutness proxy)
body=[' '.join(t for _,t in d['sections']) for d in docs]; M.max_length=None
Db=M.encode_document(body).tocsc()
heads=[(d['title']+' . '+' . '.join(dict.fromkeys(hp for hp,_ in d['sections'] if hp))).lower() for d in docs]
C=json.load(open('cands.json')); multi=[c for c in C if len(c.split())>1]
aps={'dot':[], 'min':[], 'geomean':[]}; n=0
for L in multi:
    rel=np.array([L in h for h in heads])
    if rel.sum()<3: continue
    ids=list(dict.fromkeys(TOK.encode(L,add_special_tokens=False).ids)); ids=[i for i in ids if qw[i]>=0.05] or ids
    cols=np.array([np.asarray(Db[:,i].todense()).ravel() for i in ids])
    sc={'dot':(cols*qw[ids][:,None]).sum(0),'min':cols.min(0),'geomean':np.exp(np.log(cols+1e-6).mean(0))}
    for k,s in sc.items():
        o=np.argsort(-s); r=rel[o]; aps[k].append((np.cumsum(r)/np.arange(1,nd+1))[r].mean())
    n+=1
print("multiword labels",n,{k:round(float(np.mean(v)),3) for k,v in aps.items()}, "(AP of ranking docs whose title/headings contain the phrase, scored on BODY only)")
# ---------- (b) index size on the probe corpus, format as proposed
texts,cdoc=build(docs,400,'prefix')
titles=[d['title'] for d in docs]
X=M.encode_document(texts+titles).tocsr(); mx=M.k1+1
Xq=X.copy(); Xq.data=np.rint(X.data/mx*255); Xq.data[Xq.data<16]=0; Xq.eliminate_zeros()
keep=(qw>=0.05); Xc=Xq.tocsc()
df=np.diff(Xc.indptr)*keep
nchunks=X.shape[0]; npost=int(df.sum())
print(f"chunks {nchunks} (incl {len(titles)} title chunks), postings kept {npost} = {npost/nchunks:.0f}/chunk (raw {X.nnz/nchunks:.0f}/chunk)")
def varint(a):
    out=bytearray()
    for v in a:
        v=int(v)
        while v>=128: out.append((v&127)|128); v>>=7
        out.append(v)
    return bytes(out)
def enc_token(t):
    s,e=Xc.indptr[t],Xc.indptr[t+1]; ids=Xc.indices[s:e]; imp=Xc.data[s:e].astype(np.uint8)
    o=np.argsort(ids); ids=ids[o]; imp=imp[o]
    return varint(np.diff(ids,prepend=-1)-0)+b'', imp.tobytes(), len(ids)
toks=[t for t in range(30000) if df[t]>0]
blobs={}
for t in toks:
    d_,i_,n_=enc_token(t); blobs[t]=(d_,i_,n_)
raw=sum(len(a)+len(b) for a,b,_ in blobs.values()); print(f"raw bytes/posting {raw/npost:.2f}")
def pack(nsh, how):
    order=sorted(toks,key=lambda t:-len(blobs[t][0])-len(blobs[t][1]))
    shards=[[] for _ in range(nsh)]; size=[0]*nsh
    if how=='hash':
        for t in toks: shards[(t*2654435761)%nsh].append(t)
    else:
        import heapq; h=[(0,i) for i in range(nsh)]; heapq.heapify(h)
        for t in order:
            s,i=heapq.heappop(h); shards[i].append(t); heapq.heappush(h,(s+len(blobs[t][0])+len(blobs[t][1]),i))
    gz=[]
    for sh in shards:
        sh=sorted(sh)
        hdr=np.array([len(sh)],dtype='<u4').tobytes()+b''.join(np.array([t,blobs[t][2],len(blobs[t][0])],dtype='<u4').tobytes() for t in sh)
        payload=hdr+b''.join(blobs[t][0] for t in sh)+b''.join(blobs[t][1] for t in sh)
        gz.append(len(gzip.compress(payload,9)))
    gz=np.array(gz); return gz
for nsh,how in [(64,'hash'),(64,'pack'),(256,'pack')]:
    gz=pack(nsh,how); print(f"  {nsh} shards {how}: total gz {gz.sum()/1e6:.2f} MB, bytes/posting {gz.sum()/npost:.2f}, shard gz KB p50 {np.median(gz)/1e3:.1f} max {gz.max()/1e3:.1f}")
# biggest posting lists
big=sorted(toks,key=lambda t:-blobs[t][2])[:12]; print("largest lists:",[(M.tokens[t],blobs[t][2],round(float(qw[t]),2)) for t in big])
# ---------- (c) queries: shards touched, bytes
Q=[q['query'] for q in json.load(open('/home/user/experiments/muninn-search-ettin/data/queries.json'))]+[q['query'] for q in json.load(open('/home/user/experiments/muninn-search-ettin/data/queries_hard.json'))]
ql=[len({i for i in TOK.encode(q,add_special_tokens=False).ids if qw[i]>=0.05}) for q in Q]
print("query tokens kept pct",np.percentile(ql,[10,50,90,100]))
# ---------- (d) doc table + text sizes
meta=[{'u':'https://muninn.austegard.com/'+d['id']+'.html','t':d['title'],'s':0,'d':(d['sections'][0][1][:160] if d['sections'] else '')} for d in docs]
print("doc table gz bytes/doc",len(gzip.compress(json.dumps(meta).encode(),9))/nd)
tx=gzip.compress(json.dumps(texts).encode(),9); print("chunk text gz bytes/chunk",len(tx)/len(texts),"raw",sum(map(len,texts))/len(texts))
snip=[t[:300] for t in texts]; print("300-char snippet gz bytes/chunk",len(gzip.compress(json.dumps(snip).encode(),9))/len(texts))
# vocab + qweights
vocab='\n'.join(M.tokens).encode(); print("vocab.txt gz KB",len(gzip.compress(vocab,9))/1e3, "qw u8 gz KB",len(gzip.compress(np.rint(M._diagonal/M._diagonal.max()*255).astype(np.uint8).tobytes(),9))/1e3)
