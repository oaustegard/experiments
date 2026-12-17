"""Extraction backends: contract text in, the schema's JSON record out.

  openai   any OpenAI-compatible local server with JSON-schema output: Ollama (default URL), LM Studio, llama.cpp
           `llama-server`. This is the path for Inkling 2 Mini on a laptop.
  claude   `claude -p` headless child (Haiku by default); used to exercise the pipeline where no local model runs.
  gold     ContractNLI's expert labels for the atoms, typed fields UNKNOWN. Tests the solver half on real labels.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import time
import urllib.request

from schema import ATOMS, NLI_TO_TRI, TYPED, json_schema, prompt

SYSTEM = "You extract facts from contracts into JSON. You never give legal opinions. Output only the JSON object."


def _first_json_object(text: str) -> dict:
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip())
    start = text.find("{")
    obj, _ = json.JSONDecoder().raw_decode(text[start:])
    return obj


def extract_openai(contract: str, model: str, base_url: str, timeout: int = 900) -> tuple[dict, dict]:
    body = {
        "model": model, "temperature": 0,
        "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt(contract)}],
        "response_format": {"type": "json_schema", "json_schema": {"name": "nda_facts", "schema": json_schema(), "strict": True}},
        "max_tokens": int(os.environ.get("NDA_MAX_TOKENS", "8192")),
    }
    body.update(json.loads(os.environ.get("NDA_EXTRA_BODY", "{}")))   # e.g. '{"reasoning_effort": "low"}'

    req = urllib.request.Request(base_url.rstrip("/") + "/chat/completions", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json",
                                          "Authorization": "Bearer " + os.environ.get("OPENAI_API_KEY", "local")})
    t0 = time.time()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        resp = json.load(r)
    text = resp["choices"][0]["message"]["content"]
    msg = resp["choices"][0]["message"]
    reasoning = msg.get("reasoning") or msg.get("reasoning_content") or ""
    return _first_json_object(text), {"seconds": round(time.time() - t0, 1), "usage": resp.get("usage"),
                                      "reasoning_chars": len(reasoning), "finish": resp["choices"][0].get("finish_reason")}


def _effort_ran(session_id: str | None) -> str | None:
    """The effort the child's first request actually went out at, from its transcript; None when it cannot be read."""
    if not session_id:
        return None
    import glob
    for f in glob.glob(os.path.expanduser(f"~/.claude/projects/*/{session_id}.jsonl")):
        for line in open(f):
            try:
                r = json.loads(line)
            except ValueError:
                continue
            if r.get("type") == "assistant":
                return r.get("effort")
    return None


def claude_call(text: str, model: str = "haiku", system: str = SYSTEM, timeout: int = 600) -> tuple[str, dict]:
    """One headless `claude -p` call with no tools. NDA_CLAUDE_EFFORT=low stands in for a small local model
    (Haiku at low effort sits near Inkling 2 Mini on the Artificial Analysis index).

    The child runs with the workspace's effort-escalator and model-advisor mods switched off, because the escalator
    moved children's effort (2026-12-16), and the effort its request went out at is read back from its transcript:
    a call that ran at any other effort than the one asked for raises."""
    t0 = time.time()
    cmd = ["claude", "-p", "--model", model, "--output-format", "json", "--system-prompt", system, "--tools", ""]
    want = os.environ.get("NDA_CLAUDE_EFFORT")
    if want:
        cmd += ["--effort", want]
    env = {**os.environ, "EFFORT_ESCALATOR": "off", "MODEL_ADVISOR": "off"}
    p = subprocess.run(cmd, input=text, capture_output=True, text=True, timeout=timeout, env=env)
    if p.returncode != 0:
        raise RuntimeError(f"claude -p exited {p.returncode}: {p.stderr[-400:]}")
    out = json.loads(p.stdout)
    ran = _effort_ran(out.get("session_id"))
    if want and ran is not None and ran != want:
        raise RuntimeError(f"asked for effort {want}, the request ran at {ran} (session {out.get('session_id')})")
    u = out.get("usage", {})
    return out["result"], {"seconds": round(time.time() - t0, 1), "cost_usd": out.get("total_cost_usd"),
                           "effort": want, "effort_ran": ran, "session_id": out.get("session_id"),
                           "usage": {k: u.get(k) for k in ("input_tokens", "output_tokens", "cache_creation_input_tokens")}}


def extract_claude(contract: str, model: str = "haiku", timeout: int = 600) -> tuple[dict, dict]:
    text, meta = claude_call(prompt(contract), model, SYSTEM, timeout)
    return _first_json_object(text), meta


def extract_gold(doc: dict) -> tuple[dict, dict]:
    """ContractNLI labels as a record. Gold answers carry the annotated evidence span as their quote."""
    ann = doc["annotation_sets"][0]["annotations"]
    rec = {}
    for k, (nid, _) in ATOMS.items():
        a = ann[nid]
        spans = [doc["text"][s:e] for s, e in (doc["spans"][i] for i in a["spans"])]
        quote = max(spans, key=len) if spans else ""   # the first span is sometimes just a section number
        rec[k] = {"value": NLI_TO_TRI[a["choice"]], "quote": quote}
    return rec, {}


def extract(backend: str, doc: dict, model: str | None = None, base_url: str | None = None) -> tuple[dict, dict]:
    if backend == "gold":
        return extract_gold(doc)
    if backend == "claude":
        return extract_claude(doc["text"], model or "haiku")
    if backend == "openai":
        return extract_openai(doc["text"], model or os.environ.get("NDA_MODEL", "inkling-2-mini"),
                              base_url or os.environ.get("NDA_BASE_URL", "http://localhost:11434/v1"))
    raise ValueError(backend)
