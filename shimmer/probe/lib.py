import json
import re

import numpy as np
from model2vec.sparse import SparseStaticModel

M = SparseStaticModel.from_pretrained("minishlab/shimmer", force_download=False)
TOK = M.tokenizer
def ntok(s): return len(TOK.encode(s, add_special_tokens=False).ids)
SENT = re.compile(r'(?<=[.!?])\s+')
def chunk_doc(d, T=350, ctx=True):
    """-> list of (context_prefix, body_text). Pack sections' sentences to ~T tokens; never cross an h2 unless small."""
    out=[]; 
    for hp, text in d['sections']:
        sents=SENT.split(text); cur=[]; n=0
        for s in sents:
            k=ntok(s)
            if n+k>T and cur:
                out.append((hp,' '.join(cur))); cur=[]; n=0
            cur.append(s); n+=k
        if cur: out.append((hp,' '.join(cur)))
    # merge tiny neighbours with same top heading
    merged=[]
    for hp,t in out:
        if merged and ntok(merged[-1][1])+ntok(t) <= T*0.6 and merged[-1][0].split(' > ')[0]==hp.split(' > ')[0]:
            merged[-1]=(merged[-1][0], merged[-1][1]+' '+t)
        else: merged.append((hp,t))
    return merged
def build(docs, T=350, ctx_mode='prefix'):
    texts=[]; cdoc=[]; 
    for i,d in enumerate(docs):
        for hp,t in chunk_doc(d,T):
            pre = (d['title']+'. '+(hp+'. ' if hp else '')) if ctx_mode=='prefix' else ''
            texts.append(pre+t); cdoc.append(i)
    return texts, np.array(cdoc)
def load_docs(): return json.load(open('docs.json'))
