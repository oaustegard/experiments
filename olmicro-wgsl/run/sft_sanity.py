"""Step-1 sanity for the SFT weights: run/olmicro.py vs Hugging Face on a ChatML prompt (no fixture written).
  OLMICRO_DIR=/home/user/olmicro-sft-out/final python3 olmicro-wgsl/run/sft_sanity.py"""
import sys, time
from pathlib import Path
import torch
sys.path.insert(0, str(Path(__file__).resolve().parent))
from olmicro import DL, Olmicro, config, load_weights
from chatml import prompt_ids, STOPS
from tokenizers import Tokenizer
torch.set_num_threads(4)
tok = Tokenizer.from_file(str(DL / "tokenizer.json"))
from transformers import AutoModelForCausalLM
hf = AutoModelForCausalLM.from_pretrained(str(DL), trust_remote_code=True, dtype=torch.float32).eval()
W = load_weights()
rel = load_weights("/home/user/olmicro-dl/model.safetensors")
print("tensor names identical to release:", set(W) == set(rel), "; shapes equal:", all(W[k].shape == rel[k].shape for k in W))
sd = hf.state_dict()
print("HF state_dict == safetensors:", all(torch.equal(W[k], sd[k]) for k in W))
m = Olmicro(W, config())
ids = prompt_ids(tok, [{"role": "user", "content": "What is the capital of France?"}])
print("ids", ids)
st = m.new_state(); seq = list(ids); out = None; g = []; worst = 1.0; agree = 0
for s in range(9):
    feed = seq if s == 0 else [g[-1]]
    lg = m.forward(feed, st)
    with torch.no_grad():
        out = hf(input_ids=torch.tensor([feed]), past_key_values=out.past_key_values if out else None, use_cache=True)
    hl = out.logits[0, -1]
    c = float(torch.nn.functional.cosine_similarity(lg.double(), hl.double(), dim=-1))
    a, b = int(lg.argmax()), int(hl.argmax()); g.append(a); worst = min(worst, c); agree += a == b
    print(s, f"cos {c:.9f}", a, b)
print("min cos", worst, "greedy agree", agree, "/ 9;", repr(tok.decode(g)))
sys.exit(0 if worst >= 0.99999 and agree == 9 else 1)
