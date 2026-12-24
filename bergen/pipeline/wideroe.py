"""House colours at Flatøy from aerial photographs that Fjellanger Widerøe took on 21 June 1996, published by the National Library of Norway in the public domain.
  AREA=flatoy python3 wideroe.py
Run after export.py and trim.py, and after "extras.py homes". Rewrites the wall and roof colours of the houses listed in wideroe.json in data/flatoy/buildings.bin.gz, and gives the houses of
that square the same colours in data/region/homes.bin.gz, which is what the page draws from afar. Running it again changes nothing. Writes results/flatoy_colours.json.

wideroe.json has, for each photograph, its file number and the camera fitted to it: x, y, z, yaw, pitch, focal length, roll, in the frame of common.py and in thousandths of the width.
For each house it has its number and place in buildings.bin.gz, the photograph, and one point on a sunlit wall and one on the roof, picked by eye. A word stands for a colour that was seen but
only in shade, a number means "as on that house", and null means that it was not seen. The points are in thousandths of the photograph's width, measured inside the scan's margin (see PIXEL)."""
import json, urllib.request
import cv2, numpy as np
from scipy.spatial import cKDTree
import export
from common import *
from trim import join, unpack
URL = "https://www.nb.no/services/image/resolver/URN:NBN:no-nb_digifoto_AE0100049716_%04d_F_01/full/full/0/native.jpg"
PIXEL = lambda v, width: (v * 1.06 + 20) * width / 1080
WHITE = np.array([.76, .74, .70])       # what a sunlit white wall should come out as
GREY = np.array([1, .97, .94])          # the tint that grey roofs should have in the middle: the scans turn them lilac
# The June sun lights a roof more than a wall and pales its colour in the scans. Factor and exponent for grey roofs and for red ones, chosen so that the page looks like the photographs.
ROOF, RED = np.array([.75, 1.35]), np.array([.85, 1.5])
WORDS = dict(white=(.74, .73, .69), pale=(.60, .60, .57))

def photo(n):
    f = RAW / "nb" / f"{n:04d}.jpg"
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True); f.write_bytes(urllib.request.urlopen(URL % n, timeout=120).read())
    return cv2.imread(str(f))
def sample(im, at, r):
    x, y = (int(PIXEL(v, im.shape[1])) for v in at); v = im[y - r:y + r + 1, x - r:x + r + 1, ::-1].reshape(-1, 3) / 255
    return np.median(np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4), 0)
def main():
    D = json.loads((HERE / "wideroe.json").read_text()); H = {h["id"]: h for h in D["houses"]}; seen = {}
    for k, p in D["photos"].items():
        im = photo(p["file"])
        for h in H.values():
            if str(h["photo"]) == k:
                for what, r in (("wall", 5), ("roof", 7)):
                    if isinstance(h[what], list): seen[h["id"], what] = sample(im, h[what], r)
    white = np.array([v for (_, what), v in seen.items() if what == "wall"]); white = white[(white.min(1) > .4) & (np.ptp(white, axis=1) < .25 * white.max(1))]; gain = WHITE / np.median(white, 0)
    r = np.array([v for (_, what), v in seen.items() if what == "roof"]) * gain; r = r[(r[:, 0] < 1.35 * r[:, 1]) & (r[:, 0] > .05)]; tint = GREY / np.median(r / r[:, :1], 0)
    def colour(i, what):
        v = H[i][what]
        if v is None: return None
        if isinstance(v, str): return np.array(WORDS[v])
        if isinstance(v, int): return colour(v, what)
        c = seen[i, what] * gain
        if what == "wall": return np.clip(c, .02, .82)
        m = np.clip((c[0] / c[1] - 1.35) / .4, 0, 1); k, e = ROOF + (RED - ROOF) * m; return np.clip(k * (c * tint ** (1 - m)) ** e, .015, .5)
    a, meta = unpack(OUT / "buildings.bin.gz"); new = {k: a[k].copy() for k in ("wall", "roof")}
    for i, h in H.items():
        for k in new:
            c = colour(i, k)
            if c is not None: new[k][:, i] = np.round(np.sqrt(c) * 255)
    # where every building stands: the middle of the box round its walls
    w = join(a["w"], "<i2").reshape(8, -1)[:4] / 80; wb = np.cumsum(join(a["wb"], "<i4")); t = np.repeat(np.arange(len(meta["tiles"])), [q[8] for q in meta["tiles"]]); o = np.array(meta["tiles"])[t, :2]
    N = a["wall"].shape[1]; lo, hi = np.full((N, 2), 1e9), np.full((N, 2), -1e9)
    for q in (w[:2].T + o, w[2:].T + o): np.minimum.at(lo, wb, q); np.maximum.at(hi, wb, q)
    P = (lo + hi) / 2
    off = max(np.hypot(*(P[i] - h["at"])) for i, h in H.items()); assert off < 3, f"the houses are numbered differently now: {off:.0f} m"
    export.OUT = OUT; export.pack("buildings", {k: new.get(k, v) for k, v in a.items()}, meta)
    # from afar the same houses are plain boxes: give each the colours of the building that it stands for
    f, fm = unpack(WEB / "data" / "region" / "homes.bin.gz"); K = f["k"].astype(int); q = join(f["p"], "<i2").reshape(3, -1).astype(int); at = []; n = 0
    for i, j, m in K: at.append(np.cumsum(q[:2, n:n + m], 1).T / 2 + [i * 2000, j * 2000]); n += m
    d, b = cKDTree(P).query(np.vstack(at)); near = d < 5; c = f["c"].copy(); c[:, near] = np.vstack([new["wall"], new["roof"]])[:, b[near]] // 8 * 8
    export.OUT = WEB / "data" / "region"; export.pack("homes", {**f, "c": c}, fm)
    out = dict(photos=len(D["photos"]), houses=len(H), buildings=N, walls=sum(h["wall"] is not None for h in H.values()), roofs=sum(h["roof"] is not None for h in H.values()), walls_sampled=sum(isinstance(h["wall"], list) for h in H.values()), roofs_sampled=sum(isinstance(h["roof"], list) for h in H.values()), share=round(100 * len(H) / N, 1), white_walls=len(white), gain=gain.round(3).tolist(), grey_roofs=len(r), roof_tint=tint.round(3).tolist(), far_boxes=int(near.sum()))
    (ROOT / "results" / "flatoy_colours.json").write_text(json.dumps(out, indent=1) + "\n"); print(out)
if __name__ == "__main__": main()
