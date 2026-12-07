import collections
import json
import re

import numpy as np
from lib import *

docs=load_docs(); nd=len(docs)
STOP=set(["a", "an", "the", "of", "and", "or", "to", "in", "on", "for", "with", "is", "are", "was", "were", "be", "been", "by", "at", "from", "as", "it", "its", "this", "that", "these", "those", "how", "why", "what", "when", "where", "which", "who", "your", "my", "our", "we", "you", "i", "he", "she", "they", "them", "his", "her", "their", "not", "no", "vs", "into", "over", "under", "than", "then", "so", "if", "but", "can", "could", "would", "should", "will", "may", "might", "do", "does", "did", "done", "have", "has", "had", "just", "also", "more", "most", "much", "many", "very", "one", "two", "three", "first", "second", "new", "use", "used", "using", "get", "got", "make", "made", "about", "after", "before", "between", "each", "per", "via", "out", "up", "down", "off", "all", "any", "some", "such", "only", "other", "same", "both", "own", "too", "s", "t", "d", "ll", "re", "ve", "m", "e", "g", "ie", "eg", "etc", "isn", "doesn", "don", "didn", "won", "wasn", "aren", "there", "here", "now", "still", "even", "yet", "while", "because"])
WORD=re.compile(r"[A-Za-z][A-Za-z0-9+#.\-]*[A-Za-z0-9+#]|[A-Za-z]")
def runs(text):
    out=[]; cur=[]
    for part in re.split(r"[,.;:!?()\[\]{}\"“”|/—–\n]| - ",text):
        cur=[]
        for w in WORD.findall(part):
            wl=w.lower()
            if wl in STOP or len(wl)<2: 
                if cur: out.append(cur); cur=[]
            else: cur.append(wl)
        if cur: out.append(cur)
    return out
def grams(text,n=3):
    g=set()
    for r in runs(text):
        for k in range(1,n+1):
            for i in range(len(r)-k+1): g.add(' '.join(r[i:i+k]))
    return g
# map: candidates per doc with source weights
cand_df=collections.Counter(); cand_head=collections.Counter(); per_doc=[]
for d in docs:
    head=grams(d['title'])|set().union(*[grams(hp) for hp,_ in d['sections']] or [set()])
    body=set().union(*[grams(t) for _,t in d['sections']])
    per_doc.append((head,body))
    for g in head|body: cand_df[g]+=1
    for g in head: cand_head[g]+=1
N=nd
C=[g for g,c in cand_df.items() if 4<=c<=0.3*N and (cand_head[g]>=2) ]
print("candidates total",len(cand_df),"after df band + >=2 heading/title docs:",len(C))
# vectors: whole-doc (no ctx), head chunk
body_txt=[' '.join(t for _,t in d['sections']) for d in docs]
head_txt=[d['title']+'. '+'. '.join(dict.fromkeys(hp for hp,_ in d['sections'] if hp)) for d in docs]
M.max_length=None
Db=M.encode_document(body_txt).tocsc(); Dh=M.encode_document(head_txt).tocsc()
texts,cdoc=build(docs,350,'none'); Dc=M.encode_document(texts).tocsc(); cdoc=np.array(cdoc); nch=np.bincount(cdoc,minlength=nd)
def softand(D,ids):
    cols=[np.asarray(D[:,i].todense()).ravel() for i in ids]
    return np.min(cols,axis=0)
qw=M.query_weights
def score(label):
    ids=list(dict.fromkeys(TOK.encode(label,add_special_tokens=False).ids))
    ids=[i for i in ids if qw[i]>=0.05] or ids
    b=softand(Db,ids); h=softand(Dh,ids)
    c=softand(Dc,ids); cov=np.bincount(cdoc,weights=(c>0.25).astype(float),minlength=nd)/np.maximum(nch,1)
    return b,h,cov
S=np.zeros((len(C),nd),dtype=np.float32); Hh=np.zeros_like(S); Cov=np.zeros_like(S)
for i,l in enumerate(C):
    b,h,cov=score(l); S[i]=b; Hh[i]=h; Cov[i]=cov
A=np.maximum(Hh, S*np.sqrt(np.clip(Cov,0,1)))   # aboutness: in headings, or in body weighted by coverage
np.savez('cat.npz',A=A,S=S,H=Hh,Cov=Cov); json.dump(C,open('cands.json','w'))
tau=0.30; B=A>=tau
dfL=B.sum(1); print("labels with >=4 docs at tau:",(dfL>=4).sum(), "docs with >=1 label:", (B.sum(0)>0).mean(), "labels/doc median", np.median(B.sum(0)))
# reduce: greedy weighted coverage with redundancy discount
keep=np.where((dfL>=4)&(dfL<=0.25*nd))[0]
def greedy(idx,K,sat=2):
    cover=np.zeros(nd); chosen=[]; gains=[]
    w=A[idx]*B[idx]
    for _ in range(K):
        gain=(w*(0.5**np.minimum(cover,6))[None,:]).sum(1)
        # multiword bonus (specificity), dissimilarity enforced by diminishing returns
        j=int(np.argmax(gain)); 
        if gain[j]<=0: break
        chosen.append(idx[j]); gains.append(float(gain[j])); cover+=B[idx[j]]; w[j]=0
        # kill near-duplicates (Jaccard>0.6)
        inter=(B[idx]&B[idx[j]]).sum(1); jac=inter/np.maximum((B[idx]|B[idx[j]]).sum(1),1); w[jac>0.6]=0
    return chosen,gains
sel,g=greedy(keep,160)
print("selected",len(sel)); 
print("first 60 in greedy order:",[(C[i],int(dfL[i])) for i in sel[:60]])
for K in [8,16,32,64,128,len(sel)]:
    sub=B[sel[:K]]; print(f"  prefix {K}: docs covered {(sub.sum(0)>0).mean():.2f}, mean labels/doc {sub.sum(0).mean():.2f}")
# hierarchy: parents = selected with df>=5% ; children by subsumption
par=[i for i in sel if dfL[i]>=0.05*nd][:14]; ch=[i for i in sel if i not in par]
tree=collections.defaultdict(list); orphan=[]
for c in ch:
    best=max(par,key=lambda p:(B[c]&B[p]).sum()); sub=(B[c]&B[best]).sum()/max(B[c].sum(),1)
    (tree[best] if sub>=0.5 else orphan).append((C[c],int(dfL[c]),round(float(sub),2)))
for p in par: print(f"[{C[p]} {int(dfL[p])}] ->",[x[0] for x in tree[p]][:14])
print("orphans",len(orphan),[x[0] for x in orphan[:40]])
# sample docs
for k in [0,40,120,200,260,300]:
    top=np.argsort(-A[sel,k])[:6]; print(docs[k]['id'][:50],'::',[(C[sel[i]],round(float(A[sel[i],k]),2)) for i in top if A[sel[i],k]>=tau])
