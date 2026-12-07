import json

import bm25s
import numpy as np
import Stemmer
from lib import *

docs=load_docs(); did={d['id']:i for i,d in enumerate(docs)}
QS={n:json.load(open(f'/home/user/experiments/muninn-search-ettin/data/{f}')) for n,f in [('free','queries.json'),('hard','queries_hard.json')]}
for n in QS:
    QS[n]=[q for q in QS[n] if q['chunk_id'].rsplit('#',1)[0] in did]; print(n,len(QS[n]))
def metrics(S_doc, Q):
    """S_doc: (nq, ndoc) dense scores."""
    h1=h5=rr=0
    for i,q in enumerate(Q):
        t=did[q['chunk_id'].rsplit('#',1)[0]]
        s=S_doc[i]; rank=1+int((s>s[t]).sum())  # optimistic on ties only if strictly greater
        rank+= int(((s==s[t]).sum()-1)//2)
        if s[t]<=0: rank=10**6
        h1+=rank==1; h5+=rank<=5; rr+= 1/rank if rank<=10 else 0
    n=len(Q); return f"hit@1 {h1/n:.3f} hit@5 {h5/n:.3f} mrr@10 {rr/n:.3f}"
def pool(S_chunk, cdoc, ndoc, how='max'):
    out=np.zeros((S_chunk.shape[0],ndoc),dtype=np.float32)
    if how=='max': np.maximum.at(out.T, cdoc, S_chunk.T)
    else: np.add.at(out.T, cdoc, S_chunk.T)
    return out
def shim_scores(texts, queries, X=None):
    X = M.encode_document(texts) if X is None else X
    Qm = M.encode_query(queries)
    return np.asarray((Qm @ X.T).todense(),dtype=np.float32), X
stemmer=Stemmer.Stemmer('english')
def bm25_scores(texts, queries, k1=0.9,b=0.4):
    ct=bm25s.tokenize(texts,stopwords='en',stemmer=stemmer,show_progress=False)
    r=bm25s.BM25(k1=k1,b=b,method='lucene'); r.index(ct,show_progress=False)
    qt=bm25s.tokenize(queries,stopwords='en',stemmer=stemmer,show_progress=False)
    out=np.zeros((len(queries),len(texts)),dtype=np.float32)
    vocab=r.vocab_dict
    for i in range(len(queries)):
        toks=[qt.vocab and t for t in []]
    # use get_scores per query
    inv={v:k for k,v in qt.vocab.items()}
    for i,ids in enumerate(qt.ids):
        words=[inv[j] for j in ids]
        out[i]=r.get_scores([w for w in words if w in vocab]) if any(w in vocab for w in words) else 0
    return out
def z(S): 
    mu=S.mean(1,keepdims=True); sd=S.std(1,keepdims=True)+1e-9; return (S-mu)/sd
res={}
for T in [350]:
    texts,cdoc=build(docs,T,'prefix'); texts_np,_=build(docs,T,'none')
    for n,Q in QS.items():
        qs=[q['query'] for q in Q]
        S,X=shim_scores(texts,qs); Sn,_=shim_scores(texts_np,qs)
        B=bm25_scores(texts,qs); Bn=bm25_scores(texts_np,qs)
        nd=len(docs)
        print(f"[{n}] T={T} chunks={len(texts)}")
        print("  shimmer max-pool +ctx :",metrics(pool(S,cdoc,nd),Q))
        print("  shimmer max-pool noctx:",metrics(pool(Sn,cdoc,nd),Q))
        print("  bm25    max-pool +ctx :",metrics(pool(B,cdoc,nd),Q))
        print("  bm25    max-pool noctx:",metrics(pool(Bn,cdoc,nd),Q))
        for lam in [0.25,0.5,1.0,2.0]:
            print(f"  z(shim)+{lam}*z(bm25) chunk-level:",metrics(pool(z(S)+lam*z(B),cdoc,nd)- (-50),Q))
        # title field: separate title chunk
        tt=[d['title']+'. '+' . '.join(sorted({hp for hp,_ in d['sections'] if hp})) for d in docs]
        St,_=shim_scores(tt,qs)
        for w in [0.25,0.5,1.0]:
            print(f"  shim max body(noctx) + {w}*titlechunk:",metrics(pool(Sn,cdoc,nd)+w*St,Q), "| +ctx body:",metrics(pool(S,cdoc,nd)+w*St,Q))
        # top-2 pooling
        res[(n,T)]=(S,cdoc)
np.savez('scores350.npz', **{f"{n}":res[(n,350)][0] for n in QS})
