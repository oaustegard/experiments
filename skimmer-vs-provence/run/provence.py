"""Provence (naver/provence-reranker-debertav3-v1) built from stock transformers classes.

The model repository ships its own modeling code (trust_remote_code). This module runs none of it: the network is
a DebertaV2Model, a ContextPooler and two linear heads (ranking, per-token keep/drop), loaded by name from the
repository's model.safetensors. Input layout follows the repository's TestDataset:
[CLS] normalize(question) [SEP] title-tokens sentence-tokens... [SEP], each sentence after the first encoded with a
leading space, a passage split into several sequences when it passes 512 tokens.

    python3 run/provence.py --parity       # reproduce the model card's example
"""
import json, re, string, sys
import numpy as np
import torch
from huggingface_hub import hf_hub_download
from safetensors.torch import load_file
from transformers import DebertaV2Config, DebertaV2Model, DebertaV2TokenizerFast
from transformers.models.deberta_v2.modeling_deberta_v2 import ContextPooler

REPO = "naver/provence-reranker-debertav3-v1"
CLS, SEP, PAD = 1, 2, 0


def normalize(s):
    s = s.lower()
    s = "".join(ch for ch in s if ch not in set(string.punctuation))
    return " ".join(s.split())


class Provence(torch.nn.Module):
    def __init__(self):
        super().__init__()
        cfg = json.load(open(hf_hub_download(REPO, "config.json")))
        for k in ("auto_map", "architectures", "model_type", "_name_or_path"):
            cfg.pop(k, None)
        self.config = DebertaV2Config(**cfg)
        self.deberta = DebertaV2Model(self.config)
        self.pooler = ContextPooler(self.config)
        self.classifier = torch.nn.Linear(self.pooler.output_dim, len(cfg.get("id2label", {0: 0})))   # 1 label
        self.token_classifier = torch.nn.Linear(self.config.hidden_size, 2)
        sd = load_file(hf_hub_download(REPO, "model.safetensors"))
        missing, unexpected = self.load_state_dict(sd, strict=False)
        missing = [m for m in missing if "position_ids" not in m]
        assert not missing and not unexpected, (missing, unexpected)
        self.eval()
        self.tok = DebertaV2TokenizerFast.from_pretrained(REPO)   # explicit class: no auto_map lookup

    @torch.no_grad()
    def forward(self, ids, mask):
        h = self.deberta(ids, attention_mask=mask)[0]
        rank = self.classifier(self.pooler(h))[:, 0]
        keep = torch.softmax(self.token_classifier(h), -1)[:, :, 1]
        return rank, keep

    def sequences(self, question, sents, title=None):
        """Token sequences for one passage: [(ids, [(start, end) per piece], [piece -> sentence index])].
        Piece index -1 is the title."""
        q = self.tok.encode(normalize(question), add_special_tokens=False)
        head = [CLS] + q + [SEP]
        cap = 512 - len(head) - 1
        pieces = []
        if title:
            pieces.append((-1, self.tok.encode(title, add_special_tokens=False)[:cap]))
        for j, s in enumerate(sents):
            t = self.tok.encode((" " if j else "") + s, add_special_tokens=False)
            for b in range(0, max(len(t), 1), cap):
                if t[b:b + cap]:
                    pieces.append((j, t[b:b + cap]))
        out, cur, spans, idx = [], list(head), [], []
        for j, t in pieces:
            if len(cur) + len(t) > 511 and spans:
                out.append((cur + [SEP], spans, idx)); cur, spans, idx = list(head), [], []
            spans.append((len(cur), len(cur) + len(t))); idx.append(j); cur += t
        if spans:
            out.append((cur + [SEP], spans, idx))
        return out

    def score_batch(self, seqs):
        L = max(len(s[0]) for s in seqs)
        ids = torch.full((len(seqs), L), PAD); mask = torch.zeros((len(seqs), L), dtype=torch.long)
        for b, (x, _, _) in enumerate(seqs):
            ids[b, :len(x)] = torch.tensor(x); mask[b, :len(x)] = 1
        return self(ids, mask)


def sentence_scores(model, question, sents, title=None, thresholds=(0.1, 0.5)):
    """Per sentence: mean keep-probability, and Provence's keep decision per threshold
    (share of tokens over the threshold, compared with the same threshold)."""
    seqs = model.sequences(question, sents, title)
    rank, keep = model.score_batch(seqs)
    tok_p = {j: [] for j in range(len(sents))}
    for b, (_, spans, idx) in enumerate(seqs):
        for (a, e), j in zip(spans, idx):
            if j >= 0:
                tok_p[j].extend(keep[b, a:e].tolist())
    mean_p = [float(np.mean(tok_p[j])) if tok_p[j] else 0.0 for j in range(len(sents))]
    decide = {th: [bool(tok_p[j]) and float(np.mean(np.array(tok_p[j]) > th)) > th for j in range(len(sents))]
              for th in thresholds}
    return mean_p, decide, float(rank[0])


def parity():
    m = Provence()
    context = ("Shepherd’s pie. History. In early cookery books, the dish was a means of using leftover roasted meat of any kind, and the pie dish was lined on the sides and bottom with mashed potato, as well as having a mashed potato crust on top. Variations and similar dishes. Other potato-topped pies include: The modern ”Cumberland pie” is a version with either beef or lamb and a layer of bread- crumbs and cheese on top. In medieval times, and modern-day Cumbria, the pastry crust had a filling of meat with fruits and spices.. In Quebec, a varia- tion on the cottage pie is called ”Paˆte ́ chinois”. It is made with ground beef on the bottom layer, canned corn in the middle, and mashed potato on top.. The ”shepherdess pie” is a vegetarian version made without meat, or a vegan version made without meat and dairy.. In the Netherlands, a very similar dish called ”philosopher’s stew” () often adds ingredients like beans, apples, prunes, or apple sauce.. In Brazil, a dish called in refers to the fact that a manioc puree hides a layer of sun-dried meat.")
    question = "What goes on the bottom of Shepherd’s pie?"
    sents = [s for s in re.split(r"(?<=[.!?])\s+", context) if s]
    mean_p, decide, rank = sentence_scores(m, question, sents)        # title="first_sentence": no separate title
    kept = [s for s, k in zip(sents, decide[0.1]) if k]
    print(json.dumps({"rerank_score": round(rank, 6), "expected": 3.022725, "kept": kept,
                      "mean_p": [round(x, 3) for x in mean_p]}, indent=1, ensure_ascii=False))
    ok = abs(rank - 3.022725) < 1e-3 and len(kept) == 1 and kept[0].startswith("In early cookery books")
    print("PARITY", "PASS" if ok else "FAIL")
    return ok


if __name__ == "__main__":
    if "--parity" in sys.argv:
        sys.exit(0 if parity() else 1)
