import re

import numpy as np
from lib import *

docs=load_docs(); nd=len(docs)
texts,cdoc=build(docs,350,'prefix'); X=M.encode_document(texts).tocsr()
low=[t.lower() for t in texts]
words=['bluesky','muninn','remex','sparseup','atproto','wgsl','webgpu','bsky','ccotw','haiku','jev','noul','turso','ettin','gemini','sonnet','opus','scifact','bm25','monad','subagent','mcp','onnx','matryoshka','lora','rrf','bekko','ocr','colab','tesseract','cloudflare','shader','codebook','tokenizer','anthropic','llm','idf','ndcg','jina','pytorch']
rows=[]
for w in words:
    has=np.array([re.search(r'\b'+re.escape(w)+r'\b',t) is not None for t in low]); df=has.sum()
    if df<5: continue
    q=M.encode_query([w]); s=np.asarray((q@X.T).todense()).ravel()
    top=np.argsort(-s)[:10]; p10=has[top].mean()
    # rank quality: among chunks containing word, is ordering by tf sensible? AP of literal containment
    order=np.argsort(-s); rel=has[order]; ap=(np.cumsum(rel)/np.arange(1,len(rel)+1))[rel].mean()
    nz=(s>0).sum()
    rows.append((w,int(df),p10,round(float(ap),3),int(nz)))
print("word df P@10(literal) AP(literal) n_scored")
for r in rows: print("  %-11s %4d  %.1f  %.3f  %d"%r)
print("mean P@10 %.3f mean AP %.3f"%(np.mean([r[2] for r in rows]),np.mean([r[3] for r in rows])))
bad=[r for r in rows if r[2]<1]
print("below 1.0:",bad)
