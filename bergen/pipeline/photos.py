"""Fetch the Commons photos used for colour and texture. One request at a time; honours Retry-After."""
import json, sys, time, urllib.request, urllib.parse, hashlib
from common import RAW, UA
def thumb_url(title, width):
    n = title.removeprefix("File:").replace(" ", "_"); h = hashlib.md5(n.encode()).hexdigest(); q = urllib.parse.quote(n)
    base = f"https://upload.wikimedia.org/wikipedia/commons"
    return f"{base}/{h[0]}/{h[:2]}/{q}" if not width else f"{base}/thumb/{h[0]}/{h[:2]}/{q}/{width}px-{q}"
def fetch(title, slug, width=None):
    p = RAW / "photos" / f"{slug}.jpg"
    if p.exists(): return p
    for i in range(6):
        try:
            b = urllib.request.urlopen(urllib.request.Request(thumb_url(title, width), headers={"User-Agent": UA}), timeout=90).read()
            p.write_bytes(b); print(slug, len(b), flush=True); return p
        except urllib.error.HTTPError as e:
            print(slug, e.code, e.headers.get("retry-after"), flush=True)
            if e.code in (400, 404): return None
            time.sleep(int(e.headers.get("retry-after") or 20) + 5)
        except Exception as e:
            print(slug, repr(e)[:80], flush=True); time.sleep(4)
if __name__ == "__main__":
    for l in open(sys.argv[1]):
        if l.strip():
            t, s, w = l.rstrip("\n").split("|"); fetch(t, s, int(w) or None)
