"""Evergreen or leafy, from Sentinel-2 pictures taken before the leaves come out. Needs AREA=flatoy. Writes raw/flatoy/s2_bare.npy.
In March and early April pines and spruces are the trees that still absorb red light, and they are darker in the near infrared than grass."""
import cv2, numpy as np, rasterio
from scipy import ndimage as ni
from concurrent.futures import ThreadPoolExecutor
from rasterio.windows import from_bounds
from common import *
B = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/32/V/KN/{y}/{m}/{i}/{b}.tif"
IDS = ["S2A_32VKN_20250323_1_L2A", "S2B_32VKN_20250405_0_L2A", "S2A_32VKN_20240316_0_L2A", "S2A_32VKN_20230401_0_L2A", "S2B_32VKN_20220401_0_L2A", "S2B_32VKN_20190407_0_L2A"]
BANDS = ("B04", "B08", "SCL")
def one(a):
    i, b = a; d = i.split("_")[2]
    with rasterio.open("/vsicurl/" + B.format(y=d[:4], m=int(d[4:6]), i=i, b=b)) as f:
        w = from_bounds(ORIGIN[0] + MID[0], ORIGIN[1] + MID[1], ORIGIN[0] + MID[2], ORIGIN[1] + MID[3], f.transform)
        return f.read(1, window=w, out_shape=((MID[3] - MID[1]) // 10, (MID[2] - MID[0]) // 10), boundless=True)
def layers():
    """Over MID at 10 m: how evergreen the ground cover is (above 0: evergreen), and its vegetation index in early spring."""
    a = np.load(RAW / "s2_bare.npy").astype("f4"); ok = ~np.isin(a[:, 2], (0, 1, 3, 8, 9, 10))
    med = lambda v: np.nan_to_num(np.nanmedian(np.where(ok, v, np.nan), 0))
    nd = med((a[:, 1] - a[:, 0]) / (a[:, 1] + a[:, 0] + 1))
    return nd - med(a[:, 1]) / 8700 - .417, nd
def kinds(x, y, h, seed=5):
    """0 leafy, 1 spruce, 2 pine. Spruce here is the dense planted blocks: the greenest pixels with tall trees. Other evergreens are taken as pine."""
    e, nd = layers(); at = lambda v: ni.map_coordinates(v, [(MID[3] - y) / 10 - .5, (x - MID[0]) / 10 - .5], order=1, mode="nearest")
    r = np.random.default_rng(seed); ever = at(e) + r.normal(0, .02, len(x)) > 0
    return np.where(ever, np.where((at(nd) + r.normal(0, .015, len(x)) > .785) & (h > 8), 1, 2), 0)
def cover():
    """Woods outside the detailed squares, at 20 m: share of the ground under trees, their height and how many are evergreen."""
    import grid
    d = np.array(grid.load("dom1").a); m = np.load(WORK / "mid_height1.npy", mmap_mode="r"); land = np.load(WORK / "land1.npy")
    c = np.where(land & np.isfinite(d), np.clip(np.nan_to_num(d) - m, 0, 35), 0).astype("f4"); s = (c.shape[1] // 20, c.shape[0] // 20)
    t = c > 3; share = cv2.resize(t.astype("f4"), s, interpolation=cv2.INTER_AREA); h = cv2.resize(np.where(t, c, 0).astype("f4"), s, interpolation=cv2.INTER_AREA) / np.maximum(share, .01)
    e, nd = layers(); share *= cv2.resize((nd > .35).astype("f4"), s, interpolation=cv2.INTER_AREA); ever = cv2.resize((e > 0).astype("f4"), s, interpolation=cv2.INTER_AREA)
    return np.stack([np.round(share * 255), np.round(np.clip(h * 8, 0, 255)), np.round(ever * 255)]).astype("u1")
if __name__ == "__main__":
    with ThreadPoolExecutor(8) as p: r = list(p.map(one, [(i, b) for i in IDS for b in BANDS]))
    a = np.array(r).reshape(len(IDS), len(BANDS), *r[0].shape); np.save(RAW / "s2_bare.npy", a)
    for i, q in zip(IDS, a): print(i, "cloud or shadow", round(float(np.isin(q[-1], (3, 8, 9, 10)).mean()), 3), "empty", round(float((q[0] == 0).mean()), 3))
