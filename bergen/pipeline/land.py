"""Land polygons from the OSM coastline, classified with the terrain model. Writes work/land.pkl."""
import pickle
import numpy as np, shapely
from shapely.geometry import box, LineString
from shapely.ops import unary_union, polygonize, linemerge
import grid, osm
from common import *
def main():
    B = box(MID[0] - 1500, MID[1] - 1500, MID[2] + 1500, MID[3] + 1500)
    ls = [LineString(c) for _, _, c in osm.lines("coast")]
    ls = [l for l in ls if l.intersects(B)]
    net = unary_union([l.intersection(B) for l in ls] + [B.exterior])
    P = list(polygonize(net)); dtm = grid.load("dtm1"); far = grid.load("dtm20")
    land = []
    for p in P:
        x0, y0, x1, y1 = p.bounds; rng = np.random.default_rng(0)
        q = np.column_stack([rng.uniform(x0, x1, 4000), rng.uniform(y0, y1, 4000)]); q = q[shapely.contains_xy(p, q)]
        if len(q) < 5: q = np.array(p.representative_point().coords)
        inm = (q[:, 0] > MID[0]) & (q[:, 0] < MID[2]) & (q[:, 1] > MID[1]) & (q[:, 1] < MID[3])
        z = dtm.at(q[inm, 0], q[inm, 1]) if inm.sum() > 4 else far.at(q[:, 0], q[:, 1])
        if np.nanmedian(z) > .55: land.append(p)
    land = unary_union(land)
    pickle.dump(land, open(WORK / "land.pkl", "wb"))
    print("polys", len(P), "land parts", len(getattr(land, "geoms", [land])), "area km2 %.1f of %.1f" % (land.area / 1e6, B.area / 1e6), "vertices", shapely.get_num_coordinates(land))
    return land
if __name__ == "__main__":
    land = main()
    import cv2
    s = 3.; W = int((CORE[2]-CORE[0])/s); img = np.zeros((int((CORE[3]-CORE[1])/s), W), "u1")
    for p in osm.polys(land.intersection(box(*CORE))):
        f = lambda r: (np.array(r.coords) * [1, -1] + [-CORE[0], CORE[3]]) / s
        cv2.fillPoly(img, [f(p.exterior).astype(int)] + [f(r).astype(int) for r in p.interiors], 200)
    cv2.imwrite(str(WORK / "land.png"), img)
