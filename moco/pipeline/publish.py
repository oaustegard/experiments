"""Puts the packed blocks in the public bucket, each under maps/moco/I_J-HASH.bin.gz. A block that did not change is already there, so only new ones are sent.

  python3 publish.py          uploads what is missing, then checks a sample of the public addresses against the files
Needs CF_ACCOUNT_ID and CF_API_TOKEN in the environment. They go into a request header and are never printed."""
import hashlib, json, os, random, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from common import *

API = f"https://api.cloudflare.com/client/v4/accounts/{os.environ.get('CF_ACCOUNT_ID', '')}/r2/buckets/{BUCKET}/objects"
def call(url, body=None, method="GET", key=False, tries=6):
    for n in range(tries):
        h = {"User-Agent": UA}
        if key: h |= {"Authorization": "Bearer " + os.environ["CF_API_TOKEN"], "Content-Type": "application/gzip", "Cache-Control": "public, max-age=31536000, immutable"}
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=body, method=method, headers=h), timeout=60) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            if n == tries - 1 or e.code not in (408, 429, 500, 502, 503, 504): raise RuntimeError(f"HTTP {e.code} for {url.split('/')[-1]}") from None
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if n == tries - 1: raise
        time.sleep(3 * 2 ** n)
def listed():
    """What the bucket already holds under maps/moco."""
    have, cur = set(), ""
    while True:
        d = json.loads(call(f"{API}?prefix={STORE}/&per_page=1000" + (f"&cursor={cur}" if cur else ""), key=True)); have |= {o["key"].split("/")[-1] for o in d["result"]}; i = d.get("result_info") or {}; cur = i.get("cursor")
        if not i.get("is_truncated") or not cur: return have
if __name__ == "__main__":
    I = json.loads((OUT / "index.json").read_text())["cells"]; have = listed(); F = {f"{k}-{h}.bin.gz": PACK / f"{k}.bin.gz" for k, h in I.items()}; todo = [n for n in F if n not in have]; t0 = time.time(); print(len(F), "blocks,", len(todo), "to send,", round(sum(F[n].stat().st_size for n in todo) / 1e6, 1), "MB", flush=True)
    for n in F:
        if hashlib.sha256(F[n].read_bytes()).hexdigest()[:8] != n.split("-")[-1].split(".")[0]: raise SystemExit(f"{n}: the file changed after the index was written; run extras.py index")
    with ThreadPoolExecutor(4) as p:       # the API takes 1,200 requests in five minutes
        for k, _ in enumerate(p.map(lambda n: (call(f"{API}/{STORE}/{n}", F[n].read_bytes(), "PUT", True), time.sleep(.9)), todo)):
            if k % 100 == 99: print(k + 1, f"{time.time() - t0:.0f}s", flush=True)
    gone = set(F) - listed(); S = random.sample(sorted(F), min(12, len(F))); bad = [n for n in S if call(PUBLIC + STORE + "/" + n) != F[n].read_bytes()]; print("missing", len(gone), "; differing in a sample of", len(S), ":", len(bad))
    raise SystemExit(bool(gone or bad))
