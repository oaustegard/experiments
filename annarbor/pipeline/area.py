"""The city of Ann Arbor, Michigan, with the township islands inside it."""
EPSG, ORIGIN = 26917, (273000.0, 4684000.0)       # UTM zone 17N
WEB, STORE = "deepzoom/ann-arbor-3d", "maps/annarbor"
RIDES = False
OUTLINE = [(-83.815, 42.205), (-83.815, 42.345), (-83.655, 42.345), (-83.655, 42.205)]       # a frame; the blocks are those that touch the city
WIDE = (-16000, -16000, 18000, 16000)       # the coarse land around everything
def home(a): return a[(a.subtype == "locality") & (a.names.map(lambda n: n["primary"]) == "Ann Arbor") & (a.region == "US-MI") & (a["class"] == "land")]       # rows of Overture's division areas
Z0 = 480                    # heights in the blocks are counted from here, as in Maryland, so that the page reads both
# ---- surveys
DTM = ("MI_31Co_Washtenaw_2016",)       # 1 m ground model of USGS 3DEP
DTM_NAME = "USGS_one_meter_x{x}y{y}_{s}.tif"
THIRD = ("n43w084",)        # sheet of the 1/3 arc-second model
GREEN = ("S2C_17TKG_20260607_0_L2A", "S2C_16TGM_20260607_0_L2A", "S2C_17TKG_20250602_0_L2A", "S2C_16TGN_20250602_0_L2A")       # Sentinel-2 scenes in leaf
BARE = ("S2A_17TKG_20240329_0_L2A", "S2A_16TGM_20240329_0_L2A", "S2A_17TKG_20250326_0_L2A", "S2A_16TGN_20240329_0_L2A")       # and before the leaves are out
LIDAR = "3dep"              # lidar.py: the survey of Washtenaw County, flown in April 2017 (its name says 2016), from Microsoft's Planetary Computer
CITY_DOM = False
STREETS = True              # edges.py: streets.py, in this folder, has the surveyed edges of the streets
# ---- corrections to the map
SHORT = []
REBUILT = ("North University Avenue", "East Huron River Drive", "Packard Street", "South Fourth Avenue", "South University Avenue", "John Street", "Marshall Court", "South Fifth Avenue", "South Thayer Street")       # closed for works when the map was made, open in the pictures of 2026
MAIN = "Ann Arbor"          # the name that is shown from farthest away
MODELS = []
OPEN = ("Michigan Stadium", "Burton Memorial Tower", "Ann and Robert H. Lurie Tower", "Hill Auditorium")       # deepzoom/ann-arbor-3d/landmarks.js draws them
ASPHALT = ((299, -1045, 230),)       # x, y, radius: weathered asphalt around Michigan Stadium, as pale as concrete in the photo
def ground(a, w):
    """The survey's bare ground runs over Michigan Stadium like a shallow bowl. Inside the rim the ground lies under the stands and the field; the page (town.js) walks on the stands."""
    import pickle, numpy as np, shapely, cells
    p = cells.WORK / "bowl.pkl"
    if not p.exists(): return a
    g = pickle.load(open(p, "rb")); x0, y0, x1, y1 = g.bounds
    if x1 < w[0] or x0 > w[2] or y1 < w[1] or y0 > w[3]: return a
    X, Y = np.meshgrid(np.arange(w[0], w[2]) + .5, np.arange(w[3], w[1], -1) - .5); m = shapely.contains_xy(g.buffer(-1.5), X, Y); s = cells.surface(w); s = np.minimum(np.minimum(s[::2, ::2], s[1::2, ::2]), np.minimum(s[::2, 1::2], s[1::2, 1::2])); return np.where(m, np.minimum(s, 280) - 1.8, a)
def later(a, n, w):
    """Buildings that are younger than the survey (young.py): a holds heights over the ground, two pixels to a metre, over the window w."""
    import pickle, cv2, numpy as np, cells
    from rasterio import features
    from rasterio.transform import from_origin
    p = cells.WORK / "young.pkl"
    if not p.exists(): return a
    if "Y" not in LATER: import shapely; q = pickle.load(open(p, "rb")); LATER["Y"] = q, shapely.STRtree([c[0] or c[1] for c in q])
    q, T = LATER["Y"]; from shapely.geometry import box; hit = sorted(T.query(box(*w)))
    if not len(hit): return a
    a = a.copy(); known = ~np.isnan(a)
    for k in hit:
        gone, g, h, ridge, slope, home = q[k]; x0, y0, x1, y1 = (gone or g).bounds; c0, r0, c1, r1 = max(int((x0 - w[0]) * 2) - 1, 0), max(int((w[3] - y1) * 2) - 1, 0), min(int((x1 - w[0]) * 2) + 3, a.shape[1]), min(int((w[3] - y0) * 2) + 3, a.shape[0])
        if c1 <= c0 or r1 <= r0: continue
        m = features.rasterize([gone or g], (r1 - r0, c1 - c0), transform=from_origin(w[0] + c0 / 2, w[3] - r0 / 2, .5, .5)).astype(bool); v = a[r0:r1, c0:c1]
        if gone is not None: v[m & known[r0:r1, c0:c1]] = 0; continue
        z = np.full(m.shape, h, "f4")
        if ridge: X, Y = w[0] + (c0 + np.arange(c1 - c0) + .5) / 2, w[3] - (r0 + np.arange(r1 - r0) + .5) / 2; z += slope * (np.minimum(Y - y0, y1 - Y)[:, None] if ridge == "x" else np.minimum(X - x0, x1 - X)[None]).clip(0)
        elif home: z += np.minimum(cv2.distanceTransform(np.pad(m, 1).astype("u1"), cv2.DIST_L2, 5)[1:-1, 1:-1] / 2, 5.5) * .55
        m &= known[r0:r1, c0:c1]; v[m] = np.maximum(v[m], z[m])
    return a
LATER = {}
def gone():
    """Buildings of the map and the survey that have been pulled down (young.py gone)."""
    import pickle, cells
    if "G" not in LATER: p = cells.WORK / "gone.pkl"; LATER["G"] = set(pickle.load(open(p, "rb"))) if p.exists() else set()
    return LATER["G"]
def clear():
    """Where the survey met seats, screens and railings that are neither trees nor houses: Michigan Stadium with the buildings beside it and the screens over its ends."""
    import pickle, cells, shapely
    p = cells.WORK / "bowl.pkl"; return [shapely.union_all([pickle.load(open(p, "rb")).buffer(6), shapely.box(268, -1178, 331, -912), shapely.Polygon([(181, -1101), (188, -1142), (216, -1142), (216, -945), (188, -945), (181, -986)]), shapely.Polygon([(378, -1145), (408, -1145), (420, -1100), (420, -985), (410, -948), (378, -948)])])] + [shapely.box(1043, 121.5, 1070, 163.5), shapely.box(460, -1148, 472, -1140)] if p.exists() else []       # the last two: the middle of Angell Hall, drawn with its columns, and the round hall of Crisler Center
