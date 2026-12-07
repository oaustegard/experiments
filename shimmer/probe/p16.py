import logging

import numpy as np

logging.disable(logging.WARNING)
from lib import *

docs=load_docs(); texts,cdoc=build(docs,400,'prefix'); titles=[d['title'] for d in docs]; qw=M.query_weights
X=M.encode_document(texts+titles).tocsr(); q=np.rint(X.data/1.2*255); X.data=np.where(q>=16,q,0); X.eliminate_zeros()
Xc=X.tocsc(); df=np.diff(Xc.indptr); n=X.shape[0]
keep=qw>=0.05
o=np.argsort(-df*keep)[:25]; print("largest kept lists (token, share of chunks, qw):",[(M.tokens[t],round(df[t]/n,2),round(float(qw[t]),2)) for t in o])
print("share of chunks pct over kept dims with df>0:",np.percentile(df[keep&(df>0)]/n,[50,90,99,99.9]))
print("dims in >25% of chunks:",int(((df/n>0.25)&keep).sum()),"; their share of postings: %.3f"%(df[(df/n>0.25)&keep].sum()/df[keep].sum()))
print("dims in >10% of chunks:",int(((df/n>0.10)&keep).sum()),"; their share of postings: %.3f"%(df[(df/n>0.10)&keep].sum()/df[keep].sum()))
# qw<0.1 or <0.15 cut
for c in [0.05,0.1,0.15,0.2,0.25]: print(f"  drop dims qw<{c}: {int((qw<c).sum())} dims, postings share {df[qw<c].sum()/df.sum():.3f}")
print("tokens:",[ (w, round(float(qw[M.tokens.index(w)]),3)) for w in ['the','is','does','has','refer','definition','two','both','second','not','what','how','why','search','?','##s','2','6']])
