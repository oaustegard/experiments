"""One crack-free terrain mesh for the whole view: dense in the centre, coarse at the horizon, cut along the coast.

Writes work/terrain.npz (v: x,y,z; n: nx,ny; f; zone) and work/height2.npy, the 2 m walking height field.
"""
import pickle, time
import numpy as np, shapely, triangle, cv2
from pydelatin import Delatin
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as ni
from shapely.geometry import box
import grid, osm
from common import *

def rast(geoms, g, val=1):
    tr = from_origin(g.box[0], g.box[3], g.res, g.res)
    return features.rasterize(geoms, g.a.shape, transform=tr) if geoms else np.zeros(g.a.shape, "u1")

def fill(a):
    bad = ~np.isfinite(a)
    if bad.any():
        i = ni.distance_transform_edt(bad, return_distances=False, return_indices=True); a = a[i[0], i[1]]
    return a

def clean(g, land, quay):
    """Heights on land carried right up to the coastline, so quays end in a vertical edge."""
    a = fill(np.array(g.a, "f4")); m = rast([land], g).astype(bool)
    inner = ni.binary_erosion(m, iterations=max(1, round(quay / g.res)), border_value=1) & (a > .5)
    d, i = ni.distance_transform_edt(~inner, return_indices=True)
    ext = a[i[0], i[1]]
    a = np.where(m & ~inner & (d * g.res < 14), np.maximum(a, np.minimum(ext, 6)), a)
    return np.where(m, np.maximum(a, .7), a), m

def tin(a, box_, res, err, zfloor=None):
    t = Delatin(np.ascontiguousarray(a.astype("f4")), max_error=err)
    v = np.array(t.vertices).reshape(-1, 3); H = a.shape[0]
    return np.column_stack([box_[0] + (v[:, 0] + .5) * res, box_[1] + (v[:, 1] + .5) * res, v[:, 2]])

def main():
    t0 = time.time(); land = pickle.load(open(WORK / "land.pkl", "rb"))
    lakes = [g for _, t, g in osm.areas("area") if t.get("natural") == "water" and t.get("water") not in ("drain", "stream") and g.area > 400 and box(*MID).intersects(g)]
    core = grid.load("dtm05"); mid = grid.load("dtm1"); far = grid.load("dtm20")
    # core at 1 m
    c, _ = clean(core, land, 2.0)
    m1 = grid.Grid(np.array(mid.a), MID, 1); m, mm = clean(m1, land, 2.0)
    bad = ~np.isfinite(np.asarray(core.a))
    r0 = int(MID[3] - CORE[3]); c0 = int(CORE[0] - MID[0]); n = CORE[2] - CORE[0]
    cm = m[r0:r0 + n, c0:c0 + n]
    c = np.where(bad, cv2.resize(cm, (c.shape[1], c.shape[0]), interpolation=cv2.INTER_LINEAR), c)
    c1 = cv2.resize(ni.gaussian_filter(c, 1.2), (n, n), interpolation=cv2.INTER_AREA)
    land1 = mm[r0:r0 + n, c0:c0 + n]
    c1 = np.where(land1, np.maximum(c1, .7), c1)
    # flat lakes
    lake_out = []
    for g in lakes:
        z = m1.at(*np.array(g.representative_point().coords[0])); zl = float(np.nanmedian(z))
        lake_out.append((g, zl))
    m[r0:r0 + n, c0:c0 + n] = c1
    np.save(WORK / "core_height1.npy", c1.astype("f4")); np.save(WORK / "mid_height1.npy", m.astype("f4")); np.save(WORK / "land1.npy", mm)
    pickle.dump(lake_out, open(WORK / "lakes.pkl", "wb"))
    # vertices from three nested greedy meshes; sea floor flattened so no budget goes there
    sea = lambda a, k: np.where(k, a, -3.0)
    sc = sea(ni.gaussian_filter(c1, .8), land1)
    vc = tin(ni.gaussian_filter(sc, 1.0) * land1 + sc * ~land1, CORE, 1, 1.0)
    T0 = (-1000, -1250, 800, 1000)
    vt = tin(sc[CORE[3] - T0[3]:CORE[3] - T0[1], T0[0] - CORE[0]:T0[2] - CORE[0]], T0, 1, .24)
    dom = fill(np.array(grid.load("dom1").a)); wood = rast([g for _, t, g in osm.areas("area") if t.get("natural") == "wood" or t.get("landuse") == "forest"], m1).astype(bool)
    canopy = np.where(wood & mm, np.clip(ni.gaussian_filter(dom - m, 1.5), 0, 22), 0)
    mc = m + canopy; mc[r0:r0 + n, c0:c0 + n] = m[r0:r0 + n, c0:c0 + n]
    m2 = cv2.resize(sea(mc, mm).astype("f4"), (mc.shape[1] // 4, mc.shape[0] // 4), interpolation=cv2.INTER_AREA)
    vm = tin(m2, MID, 4, 3.6)
    f = np.array(far.a); f = np.where(f < .8, -8, f)
    vf = tin(f, FAR, 20, 15)
    ins = lambda v, b, p: (v[:, 0] > b[0] - p) & (v[:, 0] < b[2] + p) & (v[:, 1] > b[1] - p) & (v[:, 1] < b[3] + p)
    V = np.vstack([vt[ins(vt, T0, -.6)], vc[ins(vc, CORE, -.6) & ~ins(vc, T0, 1)], vm[~ins(vm, CORE, 4) & ins(vm, MID, -3)], vf[~ins(vf, MID, 25)]])
    print("points", len(vt), len(vc), len(vm), len(vf), f"{time.time()-t0:.0f}s", flush=True)
    # coast and lake shore constraints inside MID
    clip = box(MID[0] + 5, MID[1] + 5, MID[2] - 5, MID[3] - 5); C = box(*CORE)
    seg_v, seg_e = [], []
    lines = []
    for p in osm.polys(land.intersection(clip)):
        for r in [p.exterior, *p.interiors]: lines.append((np.array(r.coords), True))
    clipb = clip.exterior
    for co, _ in lines:
        inc = C.intersects(shapely.LineString(co))
        r = shapely.LineString(co).simplify(.25 if inc else 1.5); L = r.length
        q = np.array(r.coords); out = []
        for a, b in zip(q[:-1], q[1:]):
            k = max(1, int(np.hypot(*(b - a)) / (12 if inc else 40))); out += [a + (b - a) * i / k for i in range(k)]
        out = np.array(out); i0 = sum(len(s) for s in seg_v); seg_v.append(out); nn = len(out)
        e = np.column_stack([np.arange(nn), (np.arange(nn) + 1) % nn]) + i0; seg_e.append(e)
    sv = np.vstack(seg_v); se = np.vstack(seg_e)
    d = shapely.distance(shapely.MultiLineString([shapely.LineString(np.vstack([s, s[:1]])) for s in seg_v]), shapely.points(V[:, :2]))
    V = V[(d > np.where(ins(V, CORE, 0), .8, 5))]
    P = np.vstack([sv, V[:, :2]])
    T = triangle.triangulate(dict(vertices=P, segments=se), "pc")
    tv, tf = T["vertices"], T["triangles"]
    # keep land triangles inside MID, everything outside it
    cen = tv[tf].mean(1); im = ins(cen, MID, -5)
    keep = np.ones(len(tf), bool); keep[im] = shapely.contains_xy(land, cen[im, 0], cen[im, 1])
    tf = tf[keep]
    H1 = grid.Grid(c1, CORE, 1); HM = grid.Grid(mc.astype("f4"), MID, 1); HF = grid.Grid(np.array(far.a), FAR, 20)
    z = np.zeros(len(tv)); k = len(sv); z[k:k + len(V)] = V[:, 2]
    # boundary heights: just inside land
    ic = ins(tv[:k], CORE, -1); z[:k] = np.where(ic, H1.at(tv[:k, 0], tv[:k, 1]), HM.at(tv[:k, 0], tv[:k, 1])); z[:k] = np.maximum(z[:k], .7)
    if len(tv) > k + len(V): e = slice(k + len(V), None); z[e] = HM.at(tv[e, 0], tv[e, 1])
    def nrm(G, s):
        a = ni.gaussian_filter(G.a.astype("f4"), s); gy, gx = np.gradient(a, G.res); return grid.Grid(-gx, G.box, G.res), grid.Grid(gy, G.box, G.res)
    N = np.zeros((len(tv), 2))
    for G, s, b in ((HF, 1, FAR), (HM, 3, MID), (H1, 1.5, CORE)):
        gx, gy = nrm(G, s); i = ins(tv, b, -1); N[i, 0] = gx.at(tv[i, 0], tv[i, 1]); N[i, 1] = gy.at(tv[i, 0], tv[i, 1])
    N /= np.sqrt(1 + (N ** 2).sum(1))[:, None]
    # quay walls
    used, inv = np.unique(tf, return_inverse=True); tf = inv.reshape(-1, 3)
    remap = -np.ones(len(tv), int); remap[used] = np.arange(len(used))
    ee = se[np.all(remap[se] >= 0, 1)]
    onclip = shapely.distance(clipb, shapely.points((sv[ee[:, 0]] + sv[ee[:, 1]]) / 2)) < 1; ee = ee[~onclip]
    np.savez(WORK / "terrain.npz", v=np.column_stack([tv, z])[used].astype("f4"), n=N[used].astype("f4"), f=tf.astype("u4"), coast=remap[ee].astype("u4"))
    zone = np.where(ins(cen[keep], CORE, 0), 0, np.where(ins(cen[keep], MID, 0), 1, 2))
    print("verts", len(used), "tris core/mid/far", np.bincount(zone), "coast segs", len(ee), f"{time.time()-t0:.0f}s")
if __name__ == "__main__": main()
