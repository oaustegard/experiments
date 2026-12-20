"""Tag every AFHQv2 training photo with a fixed vocabulary, for a prompt picker that cannot leave the corpus.

    python3 -I run/tag_photos.py NPZ OUT.jsonl --pilot 8 [--per-call 8] [--model gemini-3.5-flash-lite]
    python3 -I run/tag_photos.py NPZ OUT.jsonl [--workers 8]          # all, resumable: skips indices already in OUT

NPZ is the afhq256.npz the upsampler trains on (s256, y; the same index order as afhq64.npz). Each call sends
--per-call 256x256 JPEGs, numbered, and gets back one record per photo, constrained by a JSON schema whose
fields are enums, so the picker's vocabulary is exactly this file's. Every call's token usage goes to
OUT.usage.jsonl; --pilot prints the per-photo cost and the projection for all photos.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
from PIL import Image

sys.path.insert(0, "/mnt/skills/user/invoking-gemini/scripts")
from gemini_client import _cf_request, get_cf_credentials  # noqa: E402

MEDIA_RES = "MEDIA_RESOLUTION_LOW"
PRICE = {"gemini-3.5-flash-lite": (0.30, 2.50), "gemini-4-hydrogen": (1.50, 7.50)}  # $ per 1M in, out

SPECIES = ["cat", "dog", "lion", "lioness", "tiger", "leopard", "cheetah", "jaguar", "snow leopard", "fox", "wolf",
           "other"]
COLORS = ["black", "white", "gray", "brown", "ginger", "cream", "golden", "tan", "silver"]
PATTERN = ["solid", "tabby", "spotted", "striped", "bicolor", "tricolor", "pointed", "merle", "brindle"]
EYES = ["green", "blue", "yellow", "amber", "brown", "not visible"]
MOUTH = ["closed", "open", "tongue out"]
EARS = ["upright", "floppy", "not visible"]
AGE = ["young", "adult"]
FUR = ["short", "long", "fluffy"]
GAZE = ["at camera", "away"]
BACKGROUND = ["grass", "foliage", "indoors", "snow", "sky", "dry grass", "rocks", "sand", "water", "fabric",
              "plain or blurred"]

# short keys: output tokens are most of the cost; LONG maps them back when writing
LONG = {"sp": "species", "br": "breed", "col": "colors", "pat": "pattern", "eye": "eyes", "mo": "mouth", "age": "age",
        "bg": "bg"}
RECORD = {
    "type": "object",
    "properties": {
        "sp": {"type": "string", "enum": SPECIES},
        "br": {"type": "string", "description": "common English breed name for a cat or dog if clear, else 'none'"},
        "col": {"type": "array", "items": {"type": "string", "enum": COLORS}, "maxItems": 3},
        "pat": {"type": "string", "enum": PATTERN},
        "eye": {"type": "string", "enum": EYES},
        "mo": {"type": "string", "enum": MOUTH},
        "age": {"type": "string", "enum": AGE},
        "bg": {"type": "string", "enum": BACKGROUND},
    },
    "required": list(LONG),
    "propertyOrdering": list(LONG),
}
PROMPT = ("Each image is a close-up photo of an animal's face, numbered in order from 1. Return one record per image, "
          "in image order, describing what is visible: sp = species; br = breed (only for cats and dogs, and only "
          "when it is clear, else 'none'); col = up to three main fur colors, most prominent first; pat = fur "
          "pattern; eye = eye color; mo = mouth; age = young (kitten, puppy, cub) or adult; bg = main background. Use only the allowed values.")


def jpeg(a: np.ndarray) -> str:
    b = io.BytesIO()
    Image.fromarray(a).save(b, "JPEG", quality=88)
    return base64.b64encode(b.getvalue()).decode()


def call(model, creds, imgs, tries=4):
    parts = [{"text": PROMPT}]
    for k, a in enumerate(imgs, 1):
        parts += [{"text": f"Image {k}:"}, {"inlineData": {"mimeType": "image/jpeg", "data": jpeg(a)}}]
    cfg = {"responseMimeType": "application/json",
           "responseSchema": {"type": "array", "items": RECORD, "minItems": len(imgs), "maxItems": len(imgs)},
           "maxOutputTokens": 4000, "temperature": 0, "mediaResolution": MEDIA_RES}
    if model == "gemini-3.5-flash-lite":
        cfg["thinkingConfig"] = {"thinkingLevel": "minimal"}
    for t in range(tries):
        try:
            r = _cf_request(model, [{"parts": parts}], cfg, creds)
            text = r["candidates"][0]["content"]["parts"][0]["text"]
            recs = json.loads(text)
            if len(recs) != len(imgs):
                raise ValueError(f"got {len(recs)} records for {len(imgs)} images")
            return recs, r.get("usageMetadata", {})
        except (requests.RequestException, KeyError, ValueError, json.JSONDecodeError) as e:
            if t == tries - 1:
                print("failed:", repr(e)[:300], file=sys.stderr)
                return None, None
            time.sleep(2 * 2 ** t)
    return None, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("npz")
    ap.add_argument("out")
    ap.add_argument("--pilot", type=int, default=0, help="tag only the first N photos and print the cost projection")
    ap.add_argument("--per-call", type=int, default=8)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--model", default="gemini-3.5-flash-lite", choices=list(PRICE))
    ap.add_argument("--max-usd", type=float, default=6.0, help="stop when the measured spend passes this")
    a = ap.parse_args()
    creds = get_cf_credentials()
    if not creds:
        sys.exit("no CF gateway credentials")
    z = np.load(a.npz)
    X = z["s256"]
    n_all = len(X) if not a.pilot else a.pilot
    out, usage_f = Path(a.out), Path(a.out + ".usage.jsonl")
    done = set()
    if out.exists():
        done = {json.loads(line)["i"] for line in out.read_text().splitlines() if line.strip()}
    todo = [i for i in range(n_all) if i not in done]
    batches = [todo[k:k + a.per_call] for k in range(0, len(todo), a.per_call)]
    pin, pout = PRICE[a.model]
    spent = sum((u.get("promptTokenCount", 0) * pin + u.get("candidatesTokenCount", 0) * pout
                 + u.get("thoughtsTokenCount", 0) * pout) / 1e6
                for u in (json.loads(line) for line in usage_f.read_text().splitlines())) if usage_f.exists() else 0.0
    print(f"{len(todo)} photos to tag in {len(batches)} calls; spent so far ${spent:.3f}", flush=True)

    def work(b):
        return b, *call(a.model, creds, [X[i] for i in b])

    n_ok, t0 = 0, time.time()
    with ThreadPoolExecutor(a.workers) as ex, out.open("a") as fo, usage_f.open("a") as fu:
        for b, recs, u in ex.map(work, batches):
            if recs is None:
                continue
            for i, r in zip(b, recs):
                fo.write(json.dumps({"i": i, "y": int(z["y"][i]), **{LONG[k]: v for k, v in r.items()}}) + "\n")
            fu.write(json.dumps({**u, "photos": len(b)}) + "\n")
            fo.flush(); fu.flush()
            spent += (u.get("promptTokenCount", 0) * pin + (u.get("candidatesTokenCount", 0)
                      + u.get("thoughtsTokenCount", 0)) * pout) / 1e6
            n_ok += len(b)
            if n_ok % 400 < a.per_call:
                print(f"{n_ok} photos, ${spent:.3f}, {time.time() - t0:.0f} s", flush=True)
            if spent > a.max_usd:
                print(f"stopping: spend ${spent:.3f} passed --max-usd {a.max_usd}", flush=True)
                break
    per = spent / max(1, n_ok + len(done)) if a.pilot else None
    print(json.dumps({"tagged": n_ok, "spent_usd": round(spent, 4), "usd_per_photo": per,
                      "projected_all_usd": round(per * len(X) * 1.2, 2) if per else None}), flush=True)


if __name__ == "__main__":
    main()
