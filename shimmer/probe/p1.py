import time

import numpy as np
from model2vec import StaticModel
from model2vec.sparse import SparseStaticModel

m = SparseStaticModel.from_pretrained("minishlab/shimmer", force_download=False)
t=time.time()
b = StaticModel.from_pretrained("minishlab/blink-8M", force_download=False)
print("blink loaded", time.time()-t, b.embedding.shape, b.embedding.dtype)
print("config", b.config)
bt = b.tokens; st = m.tokens
print("same vocab:", list(bt)==list(st), len(bt), len(st))
if list(bt)!=list(st):
    sb=set(bt); ss=set(st); print("only blink", len(sb-ss), list(sb-ss)[:20], "only shimmer", len(ss-sb), list(ss-sb)[:20])
    print([ (i,a,c) for i,(a,c) in enumerate(zip(bt,st)) if a!=c][:10])
E = np.asarray(b.embedding, dtype=np.float32)
norms = np.linalg.norm(E,axis=1)
print("norm pct", np.percentile(norms,[0,1,25,50,75,99,100]))
d = m._diagonal
print("diag pct", np.percentile(d,[0,1,25,50,75,99,100]))
# relation diag vs norm
from scipy.stats import pearsonr, spearmanr

print("spearman diag~norm", spearmanr(d,norms))
for p in [1,2,0.5]:
    x = norms**p
    print(p, "pearson", pearsonr(d,x)[0], "ratio pct", np.percentile(d/x,[1,25,50,75,99]))
print("norm_scale", m.config.get("codebook"))
print("sum norms", norms.sum(), "sum norm^2", (norms**2).sum(), "mean", norms.mean(), "median", np.median(norms), "max", norms.max())
print("weights attr", getattr(b,'weights',None) is not None, getattr(b,'token_mapping',None) is not None)
np.save("norms.npy", norms)
