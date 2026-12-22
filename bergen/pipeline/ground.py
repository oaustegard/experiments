"""Ground map for the centre: signed-distance channels at 1 m so edges stay sharp when magnified, plus sky visibility.

groundA.png RGB = carriageway, paved, green distance fields (128 = edge, 8 levels per metre... see SD)
groundB.png RGB = sett/cobble field, forest field, ambient light
mid.jpg = Sentinel-2 colour for MID; far.jpg for FAR.
"""
import pickle
import numpy as np, cv2, shapely
from numba import njit, prange
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as ni
from shapely.geometry import LineString, box
from shapely.ops import unary_union
import grid, osm
from common import *
SD = 24.0   # levels per metre
WID = dict(motorway=8, trunk=8, trunk_link=5.5, primary=7.5, secondary=7, tertiary=6.5, unclassified=5.5, residential=5, living_street=5, service=3.6, busway=6.5, road=5)
FOOT = dict(footway=2.4, path=1.6, cycleway=3, steps=2.2, pedestrian=6, platform=3, track=2.8, corridor=2)

def is_lowered(t): return t.get("tunnel") in ("yes", "building_passage", "covered") or t.get("layer", "0").startswith("-") or t.get("indoor") == "yes"
def roads():
    for e, t, c in osm.lines("way"):
        h = t.get("highway")
        if not h or is_lowered(t) or h in ("proposed", "construction", "razed"): continue
        yield e, t, c, h
def main():
    C = box(*CORE).buffer(30); s = 4; H = (CORE[3]-CORE[1]) * s; W = (CORE[2]-CORE[0]) * s; tr = from_origin(CORE[0], CORE[3], 1/s, 1/s)
    R = lambda gs: features.rasterize([g for g in gs if not g.is_empty], (H, W), transform=tr).astype(bool) if gs else np.zeros((H, W), bool)
    car, paved, sett, green, wood, gravel = [], [], [], [], [], []
    for e, t, c, h in roads():
        g = LineString(c)
        if not C.intersects(g) or t.get("bridge") == "yes": continue
        su = t.get("surface", "")
        if h in WID:
            w = WID[h]
            try:
                n = float(t.get("lanes", 0)); w = max(w, n * 3.3) if n else w
            except ValueError: pass
            if t.get("area") == "yes": continue
            p = g.buffer(w / 2, cap_style="round")
            car.append(p)
            if h not in ("service", "motorway", "trunk") and t.get("sidewalk") != "no": paved.append(g.buffer(w / 2 + 1.9))
            if su in ("sett", "cobblestone", "paving_stones", "unhewn_cobblestone"): sett.append(p)
        elif h in FOOT:
            p = g.buffer(FOOT[h] / 2)
            if su in ("ground", "fine_gravel", "gravel", "dirt", "compacted", "earth", "rock", "wood", "grass") or h in ("path", "track"): gravel.append(p)
            else: paved.append(p)
            if su in ("sett", "cobblestone", "unhewn_cobblestone") or h == "pedestrian" and su != "asphalt": sett.append(p)
    water_l = []
    for e, t, g in osm.areas("area"):
        if not C.intersects(g): continue
        if t.get("highway") in ("pedestrian", "footway", "platform") or t.get("place") == "square" or t.get("area:highway"):
            paved.append(g)
            if t.get("surface", "sett") in ("sett", "cobblestone", "paving_stones", "unhewn_cobblestone"): sett.append(g)
        elif t.get("man_made") == "quay": paved.append(g); sett.append(g) if t.get("surface") != "asphalt" else None
        elif t.get("amenity") == "parking" and t.get("parking") in (None, "surface", "street_side"): car.append(g)
        elif t.get("leisure") in ("park", "garden", "pitch", "playground") or t.get("landuse") in ("grass", "cemetery", "village_green", "recreation_ground", "allotments") or t.get("natural") in ("grassland", "scrub", "heath", "fell"):
            if t.get("surface") not in ("asphalt", "paving_stones", "sett", "gravel", "fine_gravel"): green.append(g)
        elif t.get("natural") == "wood" or t.get("landuse") == "forest": wood.append(g)
        elif t.get("natural") == "water": water_l.append(g)
    B = pickle.load(open(WORK / "buildings.pkl", "rb"))
    bl = R([b["poly"] for b in B if b["fine"]])
    car, paved, sett, green, wood, gravel = map(R, (car, paved, sett, green, wood, gravel))
    # residual land: near buildings in the dense centre it is paved yard, elsewhere garden green (Sentinel NDVI decides)
    s2 = np.load(RAW / "s2.npy").astype("f4"); nd = (s2[..., 3] - s2[..., 0]) / (s2[..., 3] + s2[..., 0] + 1)
    r0 = (FAR[3]-CORE[3]) // 10; c0 = (CORE[0]-FAR[0]) // 10
    ndc = cv2.resize(nd[r0:r0+320, c0:c0+320], (W, H), interpolation=cv2.INTER_CUBIC)
    grn = (green | wood | (ndc > .48)) & ~car & ~paved & ~gravel
    if AREA == "bergen": paved2 = (paved | ((ndc < .30) & ~grn)) & ~car
    else:       # bare ground here is an asphalted yard on works and shop sites, and gravel elsewhere
        car |= R([g for _, t, g in osm.areas("area") if t.get("landuse") in ("industrial", "commercial", "retail", "harbour", "port", "railway", "garages") and C.intersects(g)]) & (ndc < .33) & ~grn & ~paved; paved2 = paved & ~car
    def sdf(m, clip=5.3):
        m = m.astype("u1"); k = clip * s
        d = np.minimum(cv2.distanceTransform(m, cv2.DIST_L2, 5), k); d -= np.minimum(cv2.distanceTransform(1 - m, cv2.DIST_L2, 5), k)
        d = cv2.resize(d / s, (W // s, H // s), interpolation=cv2.INTER_AREA)
        return np.clip(128 + d * SD, 0, 255).astype("u1")
    sett &= paved | car; wood &= ~car & ~paved & ~gravel; del nd, ndc, green, gravel, paved
    ch = [sdf(m) for m in (car, paved2, grn, sett, wood)]
    ao = skyview()
    cv2.imwrite(str(OUT / "groundA.png"), np.dstack([ch[2], ch[1], ch[0]])); cv2.imwrite(str(OUT / "groundB.png"), np.dstack([ao, ch[4], ch[3]]))
    # building mask for walking collisions, 1 m
    solid = cv2.resize(bl.astype("f4"), (W // s, H // s), interpolation=cv2.INTER_AREA) > .5
    np.save(WORK / "solid1.npy", solid); np.save(WORK / "car1.npy", cv2.resize(car.astype("f4"), (W // s, H // s), interpolation=cv2.INTER_AREA) > .5)
    colour(s2)

@njit(parallel=True, cache=True)
def svf(z, g, dirs, steps):
    H, W = g.shape; out = np.zeros((H, W), np.float32); n = len(dirs)
    for r in prange(H):
        for c in range(W):
            t = 0.0; z0 = g[r, c] + .3
            for k in range(n):
                m = 0.0
                for q in range(len(steps)):
                    i = int(r + dirs[k, 0] * steps[q]); j = int(c + dirs[k, 1] * steps[q])
                    if i < 0 or j < 0 or i >= H or j >= W: break
                    v = (z[i, j] - z0) / steps[q]
                    if v > m: m = v
                t += 1 - m / np.sqrt(1 + m * m)
            out[r, c] = t / n
    return out
def skyview():
    dom = np.nan_to_num(cv2.resize(np.array(grid.load("dom025").a), (3200, 3200), interpolation=cv2.INTER_AREA))
    g = np.load(WORK / "core_height1.npy")
    B = pickle.load(open(WORK / "buildings.pkl", "rb"))
    bl = features.rasterize([b["poly"] for b in B if b["fine"]], (3200, 3200), transform=from_origin(CORE[0], CORE[3], 1, 1)).astype(bool)
    z = np.where(bl, np.maximum(dom, g), g)   # buildings only: trees and parked ships would leave stains
    a = np.arange(16) * np.pi / 8
    o = svf(z.astype("f4"), g.astype("f4"), np.column_stack([np.sin(a), np.cos(a)]), np.array([1, 2, 3, 4.5, 6.5, 9, 13, 18, 26, 38, 60.]))
    o = np.where(bl, ni.maximum_filter(np.where(bl, 0, o), 5), o)
    return (np.clip(ni.gaussian_filter(o, .6), 0, 1) * 255).astype("u1")
def colour(s2):
    rgb = np.clip(s2[..., :3] / 10000., 0, 1)
    # drop low red glare, keep reflectance; encode sqrt at scale 0.25
    enc = lambda a: (np.sqrt(np.clip(a / .25, 0, 1)) * 255).astype("u1")[..., ::-1]
    if AREA == "bergen": cv2.imwrite(str(OUT / "far.jpg"), cv2.resize(enc(rgb), (2048, 2048), interpolation=cv2.INTER_AREA), [cv2.IMWRITE_JPEG_QUALITY, 88])
    r0 = (FAR[3]-MID[3]) // 10; c0 = (MID[0]-FAR[0]) // 10
    m = rgb[r0:r0+750, c0:c0+800]; cv2.imwrite(str(OUT / "mid.jpg"), cv2.resize(enc(m), (2048, 1920), interpolation=cv2.INTER_CUBIC), [cv2.IMWRITE_JPEG_QUALITY, 90])
if __name__ == "__main__":
    import resource
    main(); print("peak GB %.1f" % (resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e6))
