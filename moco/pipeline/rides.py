"""Rides, added one at a time. Every ride goes through `add`, the saved ones too, and region.py builds the blocks along all of them first.

  python3 rides.py add FILE [NAME]      a GPX or TCX file, a file with the reply of Muninn's `strava` tool (op route, with_streams), or JSON {name, points: [[lat, lon, metres], ...]}
  python3 rides.py list                 every ride with its length, and the blocks it needs that are not in the area or not built yet
  python3 rides.py gpx NAME             writes work/NAME.gpx, which the page's "Add a ride" takes
  python3 rides.py link NAME            prints a private link: the whole ride is in the part after the #, which a browser never sends to the server
  python3 rides.py drop NAME

A ride is kept as raw/rides/SLUG.json. That folder is not in the repository, because rides can start at somebody's home. The page has the same reader in
js/rides.js, and keeps what it reads in the browser."""
import base64, json, re, sys, zlib
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape
import numpy as np
from common import *

DIR = RAW / "rides"; DIR.mkdir(exist_ok=True)
def slug(n): return re.sub(r"[^a-z0-9]+", "-", n.lower()).strip("-") or "ride"
def decode(s, dims, unit):
    """Google's encoded polyline; with dims 1 the same encoding for one value per point."""
    out, p, i = [], [0] * dims, 0
    while i < len(s):
        for d in range(dims):
            r = sh = 0
            while True:
                b = ord(s[i]) - 63; i += 1; r |= (b & 31) << sh; sh += 5
                if b < 32: break
            p[d] += ~(r >> 1) if r & 1 else r >> 1
        out.append([v / unit for v in p])
    return np.array(out).reshape(-1, dims)
def parse(text, name=None):
    """(name, points) from any of the formats; the height is NaN where the source has none."""
    t = text.lstrip("\ufeff \n\r\t")
    if t.startswith("<"):
        r = ET.fromstring(t); tag = lambda e: e.tag.split("}")[-1]; P = []; find = lambda e, n: next((c for c in e.iter() if tag(c) == n), None); num = lambda e: float(e.text) if e is not None and e.text else np.nan
        pts = [e for e in r.iter() if tag(e) == "trkpt"] or [e for e in r.iter() if tag(e) == "rtept"]
        if pts: P = [(float(e.get("lat")), float(e.get("lon")), num(find(e, "ele"))) for e in pts]
        else: P = [(num(find(e, "LatitudeDegrees")), num(find(e, "LongitudeDegrees")), num(find(e, "AltitudeMeters"))) for e in r.iter() if tag(e) == "Trackpoint" and find(e, "LatitudeDegrees") is not None]
        n = find(r, "name") if find(r, "name") is not None else find(r, "Name"); return name or (n.text.strip() if n is not None and n.text else "Ride"), np.array(P, float).reshape(-1, 3)
    if t.startswith("{"): d = json.loads(t); p = np.array([[*q, np.nan][:3] for q in d["points"]], float); return name or d.get("name", "Ride"), p
    L = t.splitlines(); after = lambda k: next((L[i + 1].strip() for i, l in enumerate(L[:-1]) if l.startswith(k)), None); track, alt = after("track (encoded polyline"), after("altitude (same encoding")
    if not track: raise ValueError("neither GPX, TCX, JSON nor a route from the strava tool")
    p = decode(track, 2, 1e5); z = decode(alt, 1, 10) if alt else np.full((len(p), 1), np.nan); return name or L[0].split(" — ")[0].strip(), np.column_stack([p, z if len(z) == len(p) else np.full(len(p), np.nan)])
def length(p): a, b = np.radians(p[:-1, :2]), np.radians(p[1:, :2]); h = np.sin((b[:, 0] - a[:, 0]) / 2) ** 2 + np.cos(a[:, 0]) * np.cos(b[:, 0]) * np.sin((b[:, 1] - a[:, 1]) / 2) ** 2; return float((2 * 6371008.8 * np.arcsin(np.sqrt(h))).sum())
def add(text, name=None):
    n, p = parse(text, name); p = p[np.isfinite(p[:, :2]).all(1)]
    if len(p) < 2 or np.abs(p[:, 0]).max() > 90 or np.abs(p[:, 1]).max() > 180: raise ValueError("no usable track")
    q = DIR / f"{slug(n)}.json"; q.write_text(json.dumps(dict(name=n, points=[[round(a, 6), round(b, 6), None if np.isnan(z) else round(z, 1)] for a, b, z in p.tolist()]))); return q
def every():
    """{name: points}, points as rows of latitude, longitude, metres."""
    return {d["name"]: np.array([[a, b, np.nan if z is None else z] for a, b, z in d["points"]]) for d in (json.loads(f.read_text()) for f in sorted(DIR.glob("*.json")))}
def gpx(name):
    p = every()[name]; q = WORK / f"{slug(name)}.gpx"; q.write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="moco" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>{escape(name)}</name><trkseg>\n' + "\n".join(f'<trkpt lat="{a:.6f}" lon="{b:.6f}">' + ("" if np.isnan(z) else f"<ele>{z:.1f}</ele>") + "</trkpt>" for a, b, z in p) + "\n</trkseg></trk></gpx>\n"); return q
def encode(p, unit):
    """The reverse of decode, for a table with one column per value."""
    q = np.round(np.asarray(p, float) * unit).astype(int); d = np.diff(q, axis=0, prepend=np.zeros((1, q.shape[1]), int)); o = []
    for v in d.ravel().tolist():
        v = ~(v << 1) if v < 0 else v << 1
        while v >= 32: o.append(chr((32 | v & 31) + 63)); v >>= 5
        o.append(chr(v + 63))
    return "".join(o)
def link(name, page="https://austegard.com/fun-and-games/moco/"):
    p = every()[name]; z = "" if np.isnan(p[:, 2]).any() else encode(p[:, 2:], 10); c = zlib.compressobj(9, zlib.DEFLATED, -15); b = c.compress("\n".join([name, encode(p[:, :2], 1e5), z]).encode()) + c.flush()
    return f"{page}#ride=" + base64.urlsafe_b64encode(b).decode().rstrip("=")
def blocks(p):
    """The blocks a ride passes through, in order."""
    import region
    xy = np.column_stack(region.proj(p[:, 1], p[:, 0])); d = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]; s = np.arange(0, d[-1], 10.); k = np.floor(np.column_stack([np.interp(s, d, xy[:, 0]), np.interp(s, d, xy[:, 1])]) / C).astype(int); return list(dict.fromkeys(map(tuple, k.tolist())))
if __name__ == "__main__":
    c, *a = sys.argv[1:] or ["list"]
    if c == "add": print("kept as", add(Path(a[0]).read_text(), a[1] if len(a) > 1 else None).name)
    elif c == "gpx": print(gpx(a[0]))
    elif c == "link": print(link(a[0]))
    elif c == "drop": (DIR / f"{slug(a[0])}.json").unlink(); print("dropped", a[0])
    if c in ("add", "list", "drop"):
        import region
        have = set(region.candidates())
        for n, p in every().items(): k = blocks(p); built = sum((PACK / f"{i}_{j}.bin.gz").exists() for i, j in k); print(f"{n}: {length(p) / 1000:.1f} km, {len(p)} points, {len(k)} blocks, {built} built, {len([q for q in k if q not in have])} outside the area")
