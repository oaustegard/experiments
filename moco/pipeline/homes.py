"""What public records and an aerial photo say about the houses of a block. An experiment for a few blocks; paint.py and cells.py use the result where it exists.

  python3 homes.py records I,J ...    raw/homes/I_J.json: assessment records of Maryland (wall material, stories, style, year, porches, garages) and lot outlines. No owners, prices or addresses are kept
  python3 homes.py photo I,J ...      raw/homes/I_J.npy: aerial photo of March 2023, red, green, blue and near infrared, 0.2 m
  python3 homes.py paving I,J ...     raw/homes/I_J_paving.json: driveways, walks, patios and pools drawn by the planning department of Montgomery County; work/homes/I_J_ground.pkl: the same with the colour in the photo
  python3 homes.py match I,J ...      work/homes/I_J.pkl: walls, roof colour and additions of each building

Run records, photo and paving, then cells.py build, then match, then cells.py pack."""
import io, json, pickle, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import cv2, numpy as np, shapely, shapely.ops
from shapely.geometry import LineString, Point, Polygon, box
from common import *
import region

SDAT, MAP = "https://opendata.maryland.gov/resource/ed4q-f8tm.json", "https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/"
COUNTY = "https://montgomeryplans.org/server/rest/services/Overlays/"
PHOTO, RES = "https://mdgeodata.md.gov/imagery/rest/services/SixInch/SixInchImagery/ImageServer/exportImage", .2
HOMES = RAW / "homes"
FIELD = dict(id="account_id_mdp_field_acctid", lon="mdp_longitude_mdp_field_digxcord_converted_to_wgs84", lat="mdp_latitude_mdp_field_digycord_converted_to_wgs84", year="c_a_m_a_system_data_year_built_yyyy_mdp_field_yearblt_sdat_field_235", wall="additional_c_a_m_a_data_dwelling_construction_code_mdp_field_strucnst_sdat_field_263",
             style="additional_c_a_m_a_data_building_style_code_and_description_mdp_field_strustyl_descstyl_sdat_field_264", kind="additional_c_a_m_a_data_dwelling_type_mdp_field_strubldg_sdat_field_265", grade="c_a_m_a_system_data_dwelling_grade_code_and_description_mdp_field_strugrad_strudesc_sdat_field_230", area="c_a_m_a_system_data_structure_area_sq_ft_mdp_field_sqftstrc_sdat_field_241")
def get(url, post=None, tries=5, **q):
    for n in range(tries):
        try:
            d = urllib.parse.urlencode(q); r = urllib.request.Request(url if post else f"{url}?{d}", data=d.encode() if post else None, headers={"User-Agent": UA})
            with urllib.request.urlopen(r, timeout=90) as f: return f.read()
        except OSError:
            if n == tries - 1: raise
            time.sleep(2 * 2 ** n)
def layer(u, fields, box):
    """All features of a map layer in a box of the local frame, asked for in lots."""
    x0, y0, x1, y1 = box; name = u; u += "/query"; env = json.dumps(dict(xmin=x0 + ORIGIN[0], ymin=y0 + ORIGIN[1], xmax=x1 + ORIGIN[0], ymax=y1 + ORIGIN[1], spatialReference=dict(wkid=EPSG)))
    d = json.loads(get(u, True, where="1=1", geometry=env, geometryType="esriGeometryEnvelope", inSR=EPSG, spatialRel="esriSpatialRelIntersects", returnIdsOnly="true", f="json")); ids = d.get("objectIds") or []; out = []
    if "error" in d: raise SystemExit(f"{name}: {d['error']}")
    for i in range(0, len(ids), 400):
        q = json.loads(get(u, True, objectIds=",".join(map(str, ids[i:i + 400])), outFields=fields, returnGeometry="true", outSR=EPSG, f="json"))
        if "features" not in q: raise SystemExit(f"{name}: {q.get('error')}")
        out += q["features"]
    return out
def records(i, j):
    b = (i * C - 60, j * C - 60, i * C + C + 60, j * C + C + 60); lo, la = region.unproj(np.array([b[0], b[2], b[0], b[2]]), np.array([b[1], b[1], b[3], b[3]])); rows, off = [], 0
    while True:
        q = json.loads(get(SDAT, **{"$select": ",".join(f"{v} as {k}" for k, v in FIELD.items()), "$where": f"within_box(mappable_latitude_and_longitude,{la.max()},{lo.min()},{la.min()},{lo.max()})", "$order": ":id", "$limit": 5000, "$offset": off})); rows += q; off += 5000
        if len(q) < 5000: break
    sub = layer(MAP + "MD_ComputerAssistedMassAppraisal/MapServer/3", "ACCTID,SA_DSCSUBA,SA_FNDSQFT", b); lots = layer(MAP + "MD_ParcelBoundaries/MapServer/0", "ACCTID", b); at = lambda r: [round(float(v), 2) - o for v, o in zip(r, ORIGIN)]
    # the account number only joins the three tables; it is replaced by a running number
    no = {}; num = lambda a: no.setdefault(a, len(no)); R = []
    for r in rows:
        if "lon" in r and "lat" in r: x, y = region.proj(float(r.pop("lon")), float(r.pop("lat"))); R.append(r | dict(id=num(r["id"]), x=round(float(x), 1), y=round(float(y), 1)))
    out = dict(homes=R, parts=[[num(f["attributes"]["ACCTID"]), f["attributes"]["SA_DSCSUBA"], f["attributes"]["SA_FNDSQFT"]] for f in sub], lots=[[num(f["attributes"]["ACCTID"]), [[at(p) for p in ring] for ring in f["geometry"]["rings"]]] for f in lots if f.get("geometry") and (f["attributes"]["ACCTID"] or "")[:1].isdigit()])
    HOMES.mkdir(exist_ok=True); (HOMES / f"{i}_{j}.json").write_text(json.dumps(out)); print(i, j, len(R), "records", len(out["parts"]), "parts", len(out["lots"]), "lots", flush=True)
def photo(i, j):
    import rasterio
    n, k = round(C / RES), 2; m = n // k; A = np.zeros((n, n, 4), "u1")
    def one(rc):
        r, c = rc; x, y = i * C + ORIGIN[0] + c * C / k, j * C + C + ORIGIN[1] - r * C / k
        with rasterio.open(io.BytesIO(get(PHOTO, bbox=f"{x},{y - C / k},{x + C / k},{y}", bboxSR=EPSG, imageSR=EPSG, size=f"{m},{m}", format="tiff", bandIds="0,1,2,3", interpolation="RSP_BilinearInterpolation", f="image"))) as d: A[r * m:r * m + m, c * m:c * m + m] = d.read()[:4].transpose(1, 2, 0)
    with ThreadPoolExecutor(4) as ex: list(ex.map(one, [(r, c) for r in range(k) for c in range(k)]))
    HOMES.mkdir(exist_ok=True); np.save(HOMES / f"{i}_{j}.npy", A); print(i, j, "photo", A.shape, A.reshape(-1, 4).mean(0).round(), "empty", (A.max(2) == 0).mean().round(4), flush=True)
PAVED = {1201: "road", 1205: "drive", 1206: "sidewalk", 1208: "walk", 1202: "parking", 6203: "pool", 6204: "pool", 6205: "pad"}
def lin(a): a = np.asarray(a, "f4") / 255; return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def burnt(gs, i, j, m):
    z = np.zeros((m, m), "u1"); k = m / C
    for g in gs:
        for p in (g.geoms if hasattr(g, "geoms") else [g]):
            if not p.is_empty: cv2.fillPoly(z, [np.round(np.column_stack([(np.array(r.coords)[:, 0] - i * C) * k - .5, (j * C + C - np.array(r.coords)[:, 1]) * k - .5]) * 16).astype("i4") for r in (p.exterior, *p.interiors)], 1, shift=4)
    return z.astype(bool)
def paving(i, j):
    b = (i * C - 60, j * C - 60, i * C + C + 60, j * C + C + 60); out = []
    for u, only in ((COUNTY + "Sidewalks___Driveways/MapServer/3", None), (COUNTY + "Patios__Pools__and_Other_Paved_Features/FeatureServer/0", None), (COUNTY.replace("/server/", "/server9/") + "Impervious_2023/MapServer/0", "road")):
        for f in layer(u, "FEATURE_CODE", b):
            k = PAVED.get(f["attributes"]["FEATURE_CODE"])
            if k and only in (None, k) and f.get("geometry"): out.append([k, [[[round(p[0] - ORIGIN[0], 2), round(p[1] - ORIGIN[1], 2)] for p in r] for r in f["geometry"]["rings"]]])
    (HOMES / f"{i}_{j}_paving.json").write_text(json.dumps(out)); A = np.load(HOMES / f"{i}_{j}.npy").astype("f4"); G = {k: [] for k in (*set(PAVED.values()), "dark", "lot")}; n = A.shape[0]; W = box(*b)
    for k, rings in out:
        g = shapely.union_all([Polygon(r).buffer(0) for r in rings if len(r) > 3 and not shapely.LinearRing(r).is_ccw]).difference(shapely.union_all([Polygon(r).buffer(0) for r in rings if len(r) > 3 and shapely.LinearRing(r).is_ccw])).intersection(W)
        if g.is_empty: continue
        if k in ("drive", "parking"):       # asphalt is grey and darker than concrete, also where a tree shades it
            x0, y0, x1, y1 = g.bounds; c0, c1, r0, r1 = [int(np.clip(v, 0, n)) for v in ((x0 - i * C) / RES, (x1 - i * C) / RES + 1, (j * C + C - y1) / RES, (j * C + C - y0) / RES + 1)]; k2 = "parking"
            if c1 > c0 and r1 > r0:
                X, Y = np.meshgrid(i * C + (np.arange(c0, c1) + .5) * RES, j * C + C - (np.arange(r0, r1) + .5) * RES); v = A[r0:r1, c0:c1][shapely.contains_xy(g.buffer(-.3), X, Y)]
                if len(v) > 30: v = v[v[:, :3].mean(1) >= np.percentile(v[:, :3].mean(1), 50)]; R_, _, B_, _ = np.median(v, 0); k2 = "dark" if (R_ - B_) / (R_ + 1) < .135 and R_ < 165 else "drive"
                elif k == "drive": k2 = "drive"
            k = k2 if k2 != "parking" else k
        G[k].append(g)
    D = json.loads((HOMES / f"{i}_{j}.json").read_text()); home = {h["id"] for h in D["homes"] if (h.get("kind") or "").startswith("DWEL")}; G["lot"] = [p for a, r in D["lots"] if a in home for p in [Polygon(r[0]).buffer(0)] if p.area < 8000]
    (WORK / "homes").mkdir(exist_ok=True); pickle.dump(G, open(WORK / "homes" / f"{i}_{j}_ground.pkl", "wb")); print(i, j, {k: (len(v), round(sum(p.area for p in v))) for k, v in G.items()}, flush=True)
def ground(w):
    """Paving of the block with the window w, or None."""
    f = WORK / "homes" / f"{int(w[0] // C)}_{int(w[1] // C)}_ground.pkl"; return pickle.load(open(f, "rb")) if f.exists() else None

# ---- simple roofs ----------------------------------------------------------------------------------------------------------
SLOPES = (0., .1, .2, .3, .37, .44, .5, .56, .62, .69, .77, .85, .95, 1.1)
def frame(poly):
    """The outline turned so that its long side lies along u, as a grid of rectangles: angle, origin and the rectangles (u0, v0, u1, v1), the biggest first. None when the corners are not square."""
    q = np.array(poly.simplify(.35).exterior.coords)[:-1]; e = np.roll(q, -1, 0) - q; L = np.hypot(*e.T); a = np.arctan2(e[:, 1], e[:, 0]); th = np.angle((L * np.exp(4j * a)).sum()) / 4; off = np.abs((a - th + np.pi / 4) % (np.pi / 2) - np.pi / 4)
    if (L * (off > .2)).sum() > .12 * L.sum(): return None
    o = q.mean(0); R = np.array([[np.cos(th), np.sin(th)], [-np.sin(th), np.cos(th)]]); p = (q - o) @ R.T
    if np.ptp(p[:, 0]) < np.ptp(p[:, 1]): th += np.pi / 2; R = np.array([[np.cos(th), np.sin(th)], [-np.sin(th), np.cos(th)]]); p = (q - o) @ R.T
    def lines(v):
        v = np.sort(v); g = np.split(v, np.nonzero(np.diff(v) > .8)[0] + 1); return np.array([k.mean() if 0 < n < len(g) - 1 else (k.min() + k.mean()) / 2 if n == 0 else (k.max() + k.mean()) / 2 for n, k in enumerate(g)])
    U, W = lines(p[:, 0]), lines(p[:, 1])
    if len(U) < 2 or len(W) < 2 or len(U) * len(W) > 90: return None
    P = Polygon(p).buffer(0); inside = np.array([[P.intersection(box(U[a], W[b], U[a + 1], W[b + 1])).area > .5 * (U[a + 1] - U[a]) * (W[b + 1] - W[b]) for b in range(len(W) - 1)] for a in range(len(U) - 1)]); rect = []
    while inside.any():
        best = (0,)
        for a in range(len(U) - 1):
            for b in range(len(W) - 1):
                for c in range(a + 1, len(U)):
                    for d in range(b + 1, len(W)):
                        if inside[a:c, b:d].all(): s = (U[c] - U[a]) * (W[d] - W[b]); best = max(best, (s, a, b, c, d))
        if not best[0]: break
        _, a, b, c, d = best; inside[a:c, b:d] = False; rect.append((U[a], W[b], U[c], W[d]))
    return (th, o, rect) if rect and sum((r[2] - r[0]) * (r[3] - r[1]) for r in rect) > .85 * poly.area else None
def lift(kind, r, u, v):
    """How far a roof with slope 1 rises above its eaves at u, v: a ridge along u or v, four slopes, or one."""
    a, b = np.minimum(u - r[0], r[2] - u), np.minimum(v - r[1], r[3] - v)
    return dict(u=b, v=a, hip=np.minimum(a, b), n=v - r[1], s=r[3] - v, e=u - r[0], w=r[2] - u)[kind]
def fit(r, u, v, h, kinds, eaves, slopes):
    """The roof that most laser points lie on. A tree over the house gives points above the roof, which count for nothing."""
    m = (u > r[0] + .3) & (u < r[2] - .3) & (v > r[1] + .3) & (v < r[3] - .3) & np.isfinite(h); best = (-1., "u", .5 * (eaves[0] + eaves[1]), slopes[len(slopes) // 2]); n = m.sum()
    if n < 10: return best
    u, v, h = u[m], v[m], h[m]; E = np.arange(eaves[0], eaves[1] + .01, .1)
    for k in kinds:
        f = lift(k, r, u, v)
        for s in slopes:
            c = np.histogram(h - s * f, np.r_[E - .05, E[-1] + .05])[0].astype(float); c = np.convolve(c, np.ones(5), "same") / n; i = c.argmax(); g = c[i] - (.03 if k == "hip" else 0) - (.02 if k in "nsew" else 0)
            if g > best[0]: best = (float(g), k, float(E[i]), s)
    return best
def pieces(kind, r):
    """The flat faces of a roof over a rectangle, as corner lists."""
    a, b, c, d = r; mu, mv, h = (a + c) / 2, (b + d) / 2, min(c - a, d - b) / 2
    if kind == "u": return [[(a, b), (c, b), (c, mv), (a, mv)], [(a, mv), (c, mv), (c, d), (a, d)]]
    if kind == "v": return [[(a, b), (mu, b), (mu, d), (a, d)], [(mu, b), (c, b), (c, d), (mu, d)]]
    if kind == "hip" and c - a >= d - b: p, q = (a + h, mv), (c - h, mv); return [[(a, b), (c, b), q, p], [(c, b), (c, d), q], [(c, d), (a, d), p, q], [(a, d), (a, b), p]]
    if kind == "hip": p, q = (mu, b + h), (mu, d - h); return [[(a, b), (c, b), p], [(c, b), (c, d), q, p], [(c, d), (a, d), q], [(a, d), (a, b), p, q]]
    return [[(a, b), (c, b), (c, d), (a, d)]]
def roof(b, story, G, shift=True):
    """A clean roof for a building of cells.py, or None. `story` holds the limits for the height of the eaves and the slopes that fit the record, or None."""
    f = frame(b["poly"])
    if not f: return None
    th, o, rect = f; R = np.array([[np.cos(th), np.sin(th)], [-np.sin(th), np.cos(th)]]); x0, y0, x1, y1 = b["poly"].bounds; X, Y = np.meshgrid(np.arange(np.floor(x0) + .25, x1, .5), np.arange(np.floor(y0) + .25, y1, .5)); xy = np.column_stack([X.ravel(), Y.ravel()]); uv = (xy - o) @ R.T; read = lambda d: G["dom"].at(*(xy + np.array(d) @ R).T) - b["zb"]; h = read((0, 0)); h[h < 1.6] = np.nan; out = []; lim, sl = story or ((2.2, 8.5), SLOPES)
    if shift:       # the outline lies up to 1.5 m off the survey
        best = (-9,)
        for du in np.arange(-1.5, 1.6, .5):
            for dv in np.arange(-1.5, 1.6, .5):
                g = read((du, dv)); g[g < 1.6] = np.nan; q = fit(rect[0], *uv.T, g, ("u", "v", "hip"), lim, sl[2::2] if len(sl) > 6 else sl); c = q[0] - .02 * np.hypot(du, dv)
                if c > best[0]: best = (c, du, dv, g)
        if len(best) > 1: h = best[3]
    for k, r in enumerate(rect):
        su, sv = r[2] - r[0], r[3] - r[1]
        if k == 0: q = fit(r, *uv.T, h, ("u", "v", "hip") if min(su, sv) / max(su, sv) > .72 else ("u", "hip"), lim, sl); q = q if q[0] >= .3 else (q[0], "u", lim[0] * .55 + lim[1] * .45, .56 if .56 in sl else sl[-1])
        else:
            # a wing leans on the part beside it, or has a ridge of its own
            m = rect[0]; side = [e for e, t in (("n", r[1] >= m[3] - .1), ("s", r[3] <= m[1] + .1), ("e", r[0] >= m[2] - .1), ("w", r[2] <= m[0] + .1)) if t]; flip = dict(n="s", s="n", e="w", w="e"); q = fit(r, *uv.T, h, ("u", "v", *(flip[e] for e in side)), (2., min(out[0][2] + 1.2, 8.5)), SLOPES[:8]); q = q if q[0] >= .3 and min(su, sv) > 1.2 else (q[0], flip[side[0]] if side else "u", min(out[0][2], 2.7), .15)
        out.append((r, *q[1:], q[0]))
    return dict(th=th, o=o, R=R, parts=[(tuple(map(float, r)), k, e, s) for r, k, e, s, _ in out], hit=out[0][4], uv=uv, h=h, shift=best[1:3] if shift else (0, 0))
def height(F, uv):
    """Height of the roof above the foot of the house, and which part it belongs to."""
    z = np.full(len(uv), np.nan); who = np.full(len(uv), -1)
    for k, (r, kind, e, s) in enumerate(F["parts"]): m = (uv[:, 0] >= r[0] - .02) & (uv[:, 0] <= r[2] + .02) & (uv[:, 1] >= r[1] - .02) & (uv[:, 1] <= r[3] + .02) & (who < 0); z[m] = e + s * lift(kind, r, *uv[m].T); who[m] = k
    return z, who
def solid(b, F):
    """Mesh and walls of the simple roof in the form of roofs.py: corners of the outline first, then the faces of the roof, and upright faces where a part stands above its neighbour."""
    P = [box(*r) for r, *_ in F["parts"]]; U = shapely.union_all([p.buffer(.01, join_style="mitre") for p in P]).buffer(-.01, join_style="mitre")
    if U.geom_type != "Polygon" or len(U.interiors): return None
    ring = np.array(shapely.geometry.polygon.orient(U.simplify(.03), 1.).exterior.coords)[:-1]; V, W, back = [], [], lambda p: np.asarray(p) @ F["R"] + F["o"]
    def cuts(p, q):
        """Places between two corners where the roof line bends or jumps."""
        L = np.hypot(*(q - p)); s = {0., 1.}
        for r, kind, e, sl in F["parts"]:
            for c in {r[0], r[2], (r[0] + r[2]) / 2 if kind == "v" else r[0]}:
                if abs(q[0] - p[0]) > .1: s |= {(c + d - p[0]) / (q[0] - p[0]) for d in (-.02, .02)}
            for c in {r[1], r[3], (r[1] + r[3]) / 2 if kind == "u" else r[1]}:
                if abs(q[1] - p[1]) > .1: s |= {(c + d - p[1]) / (q[1] - p[1]) for d in (-.02, .02)}
        s = np.array(sorted(t for t in s if 0 <= t <= 1)); return s[np.r_[True, np.diff(s) * L > .015]], L
    for i in range(len(ring)):
        p, q = ring[i], ring[(i + 1) % len(ring)]; s, L = cuts(p, q); n = np.array([-(q - p)[1], (q - p)[0]]) / L * .03; g = p + (q - p) * s[:, None]; z = height(F, np.clip(g, p + 0 * g, p + 0 * g) if L < .01 else g * (1 - 1e-6) + (p + q) / 2 * 1e-6 + n)[0]; z = np.where(np.isfinite(z), z, np.nanmedian(z)); keep = [0]
        for k in range(1, len(s) - 1):      # only where the line really bends
            a, c = keep[-1], k + 1
            if abs(z[k] - np.interp(s[k], [s[a], s[c]], [z[a], z[c]])) > .02 or abs(z[k + 1] - z[k]) > .1 and (s[k + 1] - s[k]) * L < .06 or abs(z[k] - z[k - 1]) > .1 and (s[k] - s[k - 1]) * L < .06: keep.append(k)
        keep.append(len(s) - 1)
        for a, c in zip(keep[:-1], keep[1:]): A, B = back(g[a]), back(g[c]); V.append((*A, z[a] + b["zb"])); W.append((*A, *B, z[a] + b["zb"], z[c] + b["zb"], s[a] * L, L))
    n = len(V); f = []
    def face(c, z):
        k = len(V); V.extend((*back(p), h + b["zb"]) for p, h in zip(c, z)); f.extend((k, k + i, k + i + 1) for i in range(1, len(c) - 1))
    for k, (r, kind, e, s) in enumerate(F["parts"]):
        # the roof reaches out over the walls, except where another part stands
        side = [((r[0] - .2, None), 0), ((None, r[1] - .2), 1), ((r[2] + .2, None), 2), ((None, r[3] + .2), 3)]; free = [not any(q[0] < (x if x is not None else r[0] + t * (r[2] - r[0])) < q[2] and q[1] < (y if y is not None else r[1] + t * (r[3] - r[1])) < q[3] for m, (q, *_) in enumerate(F["parts"]) if m != k for t in (.1, .5, .9)) for (x, y), _ in side]; out = np.array(free) * (.38 if k == 0 else .25)
        if kind == "hip" and not all(free): out[:] = 0
        for c in pieces(kind, r): c = np.array(c, float); g = c.copy(); g[c[:, 0] == r[0], 0] -= out[0]; g[c[:, 1] == r[1], 1] -= out[1]; g[c[:, 0] == r[2], 0] += out[2]; g[c[:, 1] == r[3], 1] += out[3]; face(g, e + s * lift(kind, r, *g.T))
        for m, (q, kd, e2, s2) in enumerate(F["parts"][:k]):
            for ax in (0, 1):
                for own, other in ((r[ax], q[ax + 2]), (r[ax + 2], q[ax])):
                    lo, hi = max(r[1 - ax], q[1 - ax]), min(r[3 - ax], q[3 - ax])
                    if abs(own - other) > .05 or hi - lo < .1: continue
                    t = np.unique(np.clip([lo, hi, (r[1 - ax] + r[3 - ax]) / 2, (q[1 - ax] + q[3 - ax]) / 2], lo, hi)); c = np.column_stack([np.full(len(t), own), t][:: 1 if ax == 0 else -1]); z1, z2 = e + s * lift(kind, r, *c.T), e2 + s2 * lift(kd, q, *c.T)
                    for i in range(len(t) - 1): face([c[i], c[i + 1], c[i + 1], c[i]], [z1[i], z1[i + 1], z2[i + 1], z2[i]])
    V, W = np.array(V, "f4"), np.array(W, "f4"); return dict(v=V, f=np.array(f, "i4"), walls=W, zt=float(np.percentile(V[:, 2], 95)), eave=float(F["parts"][0][2] + b["zb"]), slope=float(F["parts"][0][3]))

# ---- one block: records, photo and roofs brought together ------------------------------------------------------------------------
# height of the eaves above the foot of the house, and slopes, that go with the recorded number of stories
STORY = {"1 Story": (1, (2.8, 4.4), SLOPES[1:10]), "1 1/2": (1, (2.8, 4.6), SLOPES[6:]), "2 Story": (2, (4.5, 7.2), SLOPES[1:10]), "2 1/2": (2, (4.8, 8.), SLOPES[4:]), "3 Story": (3, (7., 10.), SLOPES[:9]), "Split Foyer": (2, (3.6, 5.8), SLOPES[1:8])}
WALL = {"Brick": 1, "Frame": 2, "Siding": 2, "Asbestos": 2, "Wood": 2, "1/2 Brick": 3, "Stucco": 4, "Block": 4, "Stone": 5}
# the records do not give colours of walls: these are drawn by lot, in linear light, with shares
SIDING = {"white": ((.74, .73, .69), 34), "cream": ((.64, .57, .43), 12), "beige": ((.5, .42, .31), 11), "grey": ((.34, .35, .35), 15), "blue": ((.2, .27, .34), 7), "sage": ((.27, .32, .23), 6), "yellow": ((.64, .53, .3), 5), "charcoal": ((.07, .075, .085), 4), "tan": ((.4, .32, .22), 6)}
LATER = {"white": 40, "grey": 20, "charcoal": 14, "blue": 8, "cream": 8, "beige": 6, "sage": 4}
BRICK = {"red": ((.27, .095, .06), 44), "rose": ((.31, .14, .1), 18), "dark": ((.17, .07, .05), 14), "painted white": ((.7, .69, .65), 16), "tan": ((.42, .29, .19), 8)}
def draw(rng, m, share=None): k = list(share or m); w = np.array([(share or {q: m[q][1] for q in m})[q] for q in k], float); return np.array(m[k[rng.choice(len(k), p=w / w.sum())]][0]) * rng.uniform(.9, 1.08)
def match(i, j):
    import cells, grid, hashlib
    from cells import CAR
    w0 = (i * C, j * C, i * C + C, j * C + C); w = (i * C - 20, j * C - 20, i * C + C + 20, j * C + C + 20); cells.ready(i, j); G = dict(dom=grid.Grid(cells.surface(w), w, .5), dtm=grid.Grid(cells.height(w), w, 1)); D = json.loads((HOMES / f"{i}_{j}.json").read_text()); A = np.load(HOMES / f"{i}_{j}.npy"); n = A.shape[0]; F4 = A.astype("f4")
    B = pickle.load(open(WORK / "cells" / f"{i}_{j}.pkl", "rb"))["bld"]; px = lambda p: np.column_stack([(p[:, 0] - i * C) / RES, (j * C + C - p[:, 1]) / RES])
    nd = cv2.GaussianBlur((F4[..., 3] - F4[..., 0]) / (F4[..., 3] + F4[..., 0] + 1), (0, 0), 1.2); lots = [Polygon(r[0]).buffer(0) for _, r in D["lots"]]; P0 = ground(w0); road = F4[..., :3][burnt([p.buffer(-1) for p in P0["road"]], i, j, n)]; gain = np.array((.118, .117, .118)) / lin(np.median(road, 0)); bare = burnt([p.buffer(.5) for k in ("drive", "dark") for p in P0[k]], i, j, n)
    R = [(t, LineString(np.asarray(c)[:, :2])) for t, c in pickle.load(open(WORK / "feat" / f"{i}_{j}.pkl", "rb"))["road"]]; streets = [g for t, g in R if t["highway"] in CAR and t["highway"] != "service" and not t.get("bridge")]; T = shapely.STRtree(streets)
    # records by lot; the biggest building of a lot is the house
    H = {h["id"]: h for h in D["homes"] if (h.get("kind") or "").startswith("DWEL") and "Condo" not in (h.get("kind") or "") and "Parking" not in h["kind"]}; parts = {}; [parts.setdefault(a, []).append((s or "", q or 0)) for a, s, q in D["parts"]]; lt = shapely.STRtree(lots); own = {}
    for k, b in enumerate(B):
        for q in lt.query(b["poly"].representative_point(), "intersects"):
            a = D["lots"][q][0]
            if a in H: own.setdefault(a, []).append(k); break
    main = {max(v, key=lambda k: B[k]["poly"].area): a for a, v in own.items()}; of = {k: a for a, v in own.items() for k in v}; out, more, N = {}, [], dict(buildings=len(B), houses=len(main), roofs=0, chimneys_seen=0, chimneys_assumed=0, garages=0, porches=0, agree=[0, 0], hit=[]); tint = {}
    for k in sorted(range(len(B)), key=lambda k: k not in main):
        b = B[k]; o = {}; poly = b["poly"]; a = of.get(k); rec = H.get(a, {}); rng = np.random.default_rng(int(hashlib.sha256(b["id"].encode()).hexdigest()[:12], 16))
        # colour of the roof: the brighter, sunlit half of what the photo shows inside the outline, without trees
        q = poly.buffer(-1.) if poly.buffer(-1.).area > 8 else poly; x0, y0, x1, y1 = q.bounds; c0, c1, r0, r1 = [int(np.clip(v, 0, n)) for v in ((x0 - i * C) / RES, (x1 - i * C) / RES + 1, (j * C + C - y1) / RES, (j * C + C - y0) / RES + 1)]
        if c1 - c0 > 3 and r1 - r0 > 3:
            X, Y = np.meshgrid(i * C + (np.arange(c0, c1) + .5) * RES, j * C + C - (np.arange(r0, r1) + .5) * RES); m = shapely.contains_xy(q, X, Y) & (nd[r0:r1, c0:c1] < .22)
            if m.sum() > 60: v = A[r0:r1, c0:c1, :3][m]; g = v.mean(1); v = v[(g >= np.percentile(g, 45)) & (g <= np.percentile(g, 92))]; o["roof"] = lin(np.median(v, 0)) * gain      # asphalt on the streets sets the exposure
        if k not in main:
            if a in own: o["lot"] = True
            if a in tint and poly.area < 90: o.update(wall=tint[a], mat=2)
            out[b["id"]] = o; continue
        style, wall = rec.get("style") or "", (rec.get("wall") or "").split(" (")[0]; year = int(rec.get("year") or 0); key = next((q for q in STORY if style.startswith("STRY " + q)), None); story = STORY.get(key); split = "Split Level" in (rec.get("kind") or ""); lim = ((2.8, 6.5), SLOPES[1:10]) if split or not story else story[1:]; rowhouse = " TH " in style
        mat = next((WALL[q] for q in sorted(WALL, key=len, reverse=True) if wall.startswith(q) or q in wall), 0)
        if mat in (1, 3, 5): col = draw(rng, BRICK) if mat != 5 else np.array((.36, .33, .28))
        else: col = draw(rng, SIDING, LATER if year >= 2003 else None)
        second = draw(rng, SIDING, LATER if year >= 2003 else None)
        if mat: o.update(wall=col, second=second, mat=mat)
        tint[a] = second if mat == 1 else col; S = F = None; c = np.array(poly.centroid.coords[0]); g = streets[T.nearest(Point(c))] if len(streets) else None
        # the ground floor lies at the height of the ground before the street front; a slope may fall away behind the house
        if g is not None: p = np.array(shapely.ops.nearest_points(g, Point(c))[0].coords[0]); d = (p - c) / max(np.hypot(*(p - c)), .1); e = poly.intersection(LineString([c, c + d * 40])).length + 1.2; z = float(np.median(G["dtm"].at(*(c + d * np.array([[e], [e + .8]])).T))); o["base"] = float(np.clip(z - .15, b["zb"] - .5, b["zb"] + 3.2)); b = b | dict(zb=o["base"])
        if 45 < poly.area < 480 and not rowhouse:
            free = roof(b, None, G); F = roof(b, lim, G) if free else None
            # how often the laser alone agrees with the recorded stories; for drawing, eaves are at least 2.8 m so that a door fits
            if free and free["hit"] > .5 and story: N["agree"][0] += (2.3 if story[0] == 1 else lim[0][0]) - .3 <= free["parts"][0][2] <= lim[0][1] + .3; N["agree"][1] += 1
            S = solid(b, F) if F else None
        floors = story[0] if story else 1 if not S or S["eave"] - b["zb"] < 4.4 else 2
        if S and len(S["v"]) <= 255: o["mesh"] = S; N["roofs"] += 1; N["hit"].append(F["hit"])
        W = o["mesh"]["walls"] if "mesh" in o else b["walls"]; eave = (o["mesh"]["eave"] if "mesh" in o else b["eave"]) - b["zb"]; o["floor"] = float(np.clip((eave - .4) / floors, 2.35, 3.1)); o["stories"] = floors
        # the street front, and what stands before it
        if g is not None:
            walls = {}
            for q in W:
                u = (q[2:4] - q[:2]) / max(np.hypot(*(q[2:4] - q[:2])), 1e-6); s = tuple(np.round(q[:2] - u * q[6], 1)); walls.setdefault((s, round(float(q[7]), 1)), (q[:2] - u * q[6], u, float(q[7])))
            walls = list(walls.values()); norm = lambda u: np.array([u[1], -u[0]]); face = max(walls, key=lambda q: (norm(q[1]) @ d > .7) * 100 + min(q[2], 14) * (norm(q[1]) @ d)); s, u, length = face; nn = norm(u); o["front"] = float(np.arctan2(-nn[0], nn[1])); cell = lambda l: ((l - .3) / max(1, np.floor((l - .5) / 2.35)), int(max(1, np.floor((l - .5) / 2.35))))
            cw, cn = cell(length); e = cn // 2 if floors == 2 or cn < 3 else int(rng.integers(cn // 3, cn - cn // 3)); at = lambda s, u, x: s + u * x; put = lambda kind, p, nn, *z: more.append([kind, round(float(p[0]), 2), round(float(p[1]), 2), round(float(b["zb"]), 2), round(float(np.arctan2(-nn[0], nn[1])), 3), *z]); taken = []
            subs = parts.get(a, []); gar = [(t, q) for t, q in subs if t.startswith("ATGR") and "Carport" not in t]
            if gar:
                best = (.33,)
                for q in walls:
                    m = norm(q[1]); qc, qn = cell(q[2])
                    if q[2] < 3 or m @ d < -.4: continue
                    for z in range(qn):
                        mid = at(q[0], q[1], .15 + (z + .5) * qc); P = px(np.array([mid + m * r + q[1] * t for r in np.arange(.8, 5, .4) for t in (-1, -.5, 0, .5, 1)])).astype(int); P = P[(P >= 0).all(1) & (P < n).all(1)]; v = bare[P[:, 1], P[:, 0]].mean() if len(P) else 0
                        if v + .15 * (m @ d) > best[0]: best = (v + .15 * (m @ d), mid, m, qc, z, q)
                if len(best) > 1: wide = 4.9 if sum(q for _, q in gar) > 380 and best[3] * 2 < best[5][2] and best[3] > 2.6 else min(2.75, best[3] * .93); put("g", best[1], best[2], round(wide, 2), 2.15, int(rng.integers(0, 3))); N["garages"] += 1; taken = [best[4]] if best[5][2] == length and np.allclose(best[5][0], s) else []; o["gate"] = taken[0] if taken else 15
            if e in taken: e = e + 1 if e + 1 < cn else max(e - 1, 0)
            o["door"] = e; o["length"] = length; door = at(s, u, .15 + (e + .5) * cw); put("d", door, nn, int(rng.integers(0, 6))); porch = [q for t, q in subs if t.startswith("PRCH 1 Story Open")]
            if porch and min(porch) * .0929 <= 13: q = min(porch) * .0929; pw = float(np.clip(q / 1.5, 1.7, min(length, 7.5))); mid = float(np.clip(.15 + (e + .5) * cw, pw / 2, max(length - pw / 2, pw / 2))); put("p", at(s, u, mid), nn, round(pw, 2), round(float(np.clip(q / pw, 1.1, 2.6)), 2), round(min(eave - .15, 2.75), 2)); N["porches"] += 1
            o["shut"] = bool(1935 < year < 1995 and mat in (1, 2, 3) and rng.random() < .6)
        if "mesh" in o:
            z, who = height(F, F["uv"]); dz = F["h"] - z; nx = round(np.floor(poly.bounds[2]) + 1 - np.floor(poly.bounds[0])) * 2; uv = F["uv"]; r, kind, e0, sl = F["parts"][0]; m = (dz > .45) & (dz < 2.6) & (who == 0); spots = []; idx = np.nonzero(m)[0]
            if len(idx):
                g = shapely.union_all([box(*(uv[q] - .27), *(uv[q] + .27)) for q in idx])
                for p in (g.geoms if hasattr(g, "geoms") else [g]):
                    if .2 < p.area < 2.2: q = np.array(p.centroid.coords[0]); ring = np.hypot(*(uv - q).T); calm = np.nanmean(np.abs(dz[(ring > 1.) & (ring < 2.2) & (who == 0)]) < .4) if ((ring > 1.) & (ring < 2.2) & (who == 0)).any() else 0; spots.append((calm, q))
            spots = [q for v, q in sorted(spots, key=lambda q: -q[0]) if v > .7][:1]; seen = bool(spots)
            if not seen and 1900 < year < 1985: end = rng.random() < .5; mv, mu = (r[1] + r[3]) / 2, (r[0] + r[2]) / 2; spots = [np.array([(r[0] + .45) if end else (r[2] - .45), mv + .7]) if kind != "v" else np.array([mu + .7, (r[1] + .45) if end else (r[3] - .45)])]
            for q in spots: p = q @ F["R"] + F["o"]; zr = float(height(F, q[None])[0][0]); top = e0 + sl * min(r[2] - r[0], r[3] - r[1]) / 2 + .75; more.append(["c", round(float(p[0]), 2), round(float(p[1]), 2), round(b["zb"] + zr - .5, 2), round(float(F["th"]), 3), round(max(top, zr + .9) - zr + .5, 2)]); N["chimneys_seen" if seen else "chimneys_assumed"] += 1
        out[b["id"]] = o
    (WORK / "homes").mkdir(exist_ok=True); pickle.dump(dict(homes=out, more=more, tally=N), open(WORK / "homes" / f"{i}_{j}.pkl", "wb")); N["hit"] = round(float(np.median(N["hit"] or [0])), 2); R = np.array([q["roof"] for q in out.values() if "roof" in q]); print(i, j, N, "roof colour", np.percentile(R, [10, 50, 90], 0).round(3).tolist(), flush=True)
def apply(stem, B, col):
    """Buildings and colours of a block of cells.py with what is known of its houses put in: used by cells.py and extras.py."""
    f = WORK / "homes" / f"{stem}.pkl"
    if not f.exists(): return B, col, []
    D = pickle.load(open(f, "rb")); out, tone = [], []; enc = lambda c, hi: np.round(np.sqrt(np.clip(c, .015, hi)) * 255).astype(int)
    for b, (st, w, r) in zip(B, col):
        h = D["homes"].get(b["id"], {})
        if "stories" not in h and "lot" in h and b["poly"].area < 75: b = b | dict(tags=b["tags"] | dict(building="garage" if b["poly"].area > 26 else "shed"))       # its height may be that of a tree
        if "base" in h: b = b | dict(zb=h["base"], zmin=min(b["zmin"], h["base"]))
        if "mesh" in h: b = b | h["mesh"]
        if "mat" in h and st != 4: b = b | dict(own=(h["mat"] | bool(h.get("shut")) << 3, round(h.get("floor", 0) * 50), *enc(h.get("second", h["wall"]), .82), round(h.get("front", 0) % (2 * np.pi) / (2 * np.pi) * 255), min(h.get("door", 15), 15) | min(h.get("gate", 15), 15) << 4, min(255, round(h.get("length", 0) / .15)))); w = enc(h["wall"], .82); st = 0 if "stories" in h else st
        elif "wall" in h: w = enc(h["wall"], .82)       # a bigger building keeps its style and takes the colour in the photographs
        if "roof" in h: r = enc(np.array(h["roof"]), .6)
        out.append(b); tone.append((st, w, r))
    return out, tone, D["more"]
if __name__ == "__main__":
    cmd, *a = sys.argv[1:]
    for q in a: globals()[cmd](*map(int, q.split(",")))
