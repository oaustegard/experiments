"""Instruction mask for SPECTER3-late, written here instead of loading the checkpoint's colbert_modules.py.

A query is encoded as "[Q] Instruct: {task}\nQuery: {text}". The encoder attends to the whole string, but the tokens
from "Instruct" through the first "Query:" are removed from the query's scoring mask, so MaxSim counts only the query
text. Same behaviour as the checkpoint's InstructionMask (start within the first 8 tokens, span under max_span tokens,
a query left with no tokens keeps its original mask); configuration is read from 3_InstructionMask/config.json.
"""
from __future__ import annotations

import torch
from sentence_transformers.base.modules.module import Module


def _first(ids: torch.Tensor, pat: list[int], after: torch.Tensor | None = None):
    B, T = ids.shape
    n = len(pat)
    m = torch.ones(B, T - n + 1, dtype=torch.bool, device=ids.device)
    for k, t in enumerate(pat):
        m &= ids[:, k:T - n + 1 + k] == t
    if after is not None:
        m &= torch.arange(T - n + 1, device=ids.device)[None] > after[:, None]
    return m.any(1), m.int().argmax(1)


class InstructionMask(Module):
    config_keys: list[str] = ["start_ids", "end_ids", "max_span"]
    forward_kwargs: set[str] = {"task"}

    def __init__(self, start_ids: list[int], end_ids: list[int], max_span: int = 128) -> None:
        super().__init__()
        self.start_ids, self.end_ids, self.max_span = list(start_ids), list(end_ids), max_span

    def span(self, ids: torch.Tensor) -> torch.Tensor:
        B, T = ids.shape
        if T < len(self.start_ids) + len(self.end_ids):
            return torch.zeros(B, T, dtype=torch.bool, device=ids.device)
        has_s, s = _first(ids, self.start_ids)
        has_s &= s <= 8
        has_e, e = _first(ids, self.end_ids, after=s)
        e = e + len(self.end_ids) - 1
        ok = has_s & has_e & (e - s < self.max_span)
        pos = torch.arange(T, device=ids.device)[None]
        return ok[:, None] & (pos >= s[:, None]) & (pos <= e[:, None])

    def forward(self, features, task: str | None = None):
        if task != "query" or "input_ids" not in features:
            return features
        mask = features["attention_mask"].bool()
        new = mask & ~self.span(features["input_ids"])
        empty = ~new.any(1)
        new[empty] = mask[empty]
        features["attention_mask"] = new
        return features

    def save(self, output_path: str, *args, **kwargs) -> None:
        self.save_config(output_path)
