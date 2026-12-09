"""CPU fp32 reference embeddings for the pilot's FIDELITY texts (same sample as encode_job.build_table)."""
import random
import sys

import numpy as np
import pyarrow.parquet as pq
from sentence_transformers import SentenceTransformer

t = pq.read_table(sys.argv[1]).to_pydict()
texts = dict(zip(t["key"], t["text"]))
keys = sorted(texts)
fid = random.Random(0).sample(keys, int(sys.argv[2]))[:64]
import torch
m = SentenceTransformer("allenai/specter3-base", device="cpu", model_kwargs={"dtype": torch.float32})
m.max_seq_length = 4096
E = m.encode([texts[k] for k in fid], batch_size=8, normalize_embeddings=True, convert_to_numpy=True)
np.savez(sys.argv[3], keys=np.array(fid), emb=E.astype(np.float32))
print(E.shape, np.isfinite(E).all())
