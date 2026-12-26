"""What the page's map looks up: house addresses, and places people know by name (shops, schools, parks, churches, stations), inside the built blocks.

  python3 find.py      raw/find_*.parquet from Overture Maps, then data/find.bin.gz, whose hash goes into data/index.json

Street names are not in here: the page takes those from streets.bin.gz. Positions are whole metres in the local frame."""
import re, sys, time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import numpy as np, pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq, shapely
from common import *
import json, region
from extras import hash8, pack
from overture import REL
from paint import split
KIND = dict(address=("addresses", ["street", "number", "postal_city", "address_levels", "geometry", "bbox"]), place=("places", ["names", "confidence", "operating_status", "basic_category", "geometry", "bbox"]))
# The categories that are kept, by the word the page shows. Offices, practices and home businesses are left out: they are most of the list, and many are somebody's house.
SHOW = {"Restaurant": "restaurant casual_eatery fast_food_restaurant food_court", "Café": "cafe coffee_shop smoothie_juice_bar", "Bar": "bar lounge brewery winery distillery dance_club comedy_club", "Food shop": "food_and_beverage_store farmers_market market convenience_store",
        "Shop": "fashion_and_apparel_store electronics_store hardware_home_and_garden_store specialty_store sporting_goods_store second_hand_store books_music_and_video_store discount_store arts_crafts_and_hobby_store department_store office_supply_store toys_and_games_store warehouse_club_store superstore pharmacy_and_drug_store shopping flowers_and_gifts_store animal_and_pet_store musical_instrument_and_pro_audio_store", "Shopping mall": "shopping_mall",
        "School": "elementary_school middle_school high_school place_of_learning specialty_school", "College": "college_university campus_building", "Library": "library", "Museum": "museum planetarium aquarium", "Gallery": "art_gallery", "Theater": "theatre_venue performing_arts_venue movie_theater music_venue", "Venue": "stadium_arena event_venue fairgrounds festival_venue cultural_center community_center",
        "Park": "park national_park nature_reserve dog_park garden playground campground forest", "Trail": "recreational_trail_or_path", "Golf course": "golf_course country_club", "Pool": "swimming_pool", "Sports ground": "sport_field sport_court sports_complex skate_park skating_rink sport_or_recreation_club", "Gym": "gym fitness_studio",
        "Church": "christian_place_of_worship", "Synagogue": "jewish_place_of_worship", "Mosque": "muslim_place_of_worship", "Temple": "buddhist_place_of_worship hindu_place_of_worship", "Place of worship": "place_of_worship", "Cemetery": "cemetery", "Sight": "historic_site monument memorial_site sculpture_statue fort castle public_plaza public_fountain zoo",
        "Hotel": "hotel lodging inn resort bed_and_breakfast", "Hospital": "hospital emergency_department urgent_care_clinic", "Station": "train_station public_transit_facility_or_service", "Airport": "airport", "Marina": "marina", "Post, fire or police": "fire_station police_station courthouse", "Government": "government_office government_department embassy", "Bank": "bank_or_credit_union", "Fuel": "gas_station fueling_station", "Water": "lake river waterfall canal", "Mountain": "mountain"}
OF = {c: i for i, v in enumerate(SHOW.values()) for c in v.split()}
def get(ty):
    p = RAW / f"find_{ty}.parquet"; t = time.time()
    if p.exists(): return f"{ty} there"
    x0, y0, x1, y1 = region.bounds(); lon, lat = region.unproj([x0, x0, x1, x1], [y0, y1, y0, y1]); f = lambda k: pc.field("bbox", k); th, cols = KIND[ty]
    d = ds.dataset(REL + f"theme={th}/type={ty}/", filesystem=fs.S3FileSystem(anonymous=True, region="us-west-2"), format="parquet"); q = d.to_table(columns=cols, filter=(f("xmin") < max(lon)) & (f("xmax") > min(lon)) & (f("ymin") < max(lat)) & (f("ymax") > min(lat)))
    pq.write_table(q, str(p) + ".part", compression="zstd"); Path(str(p) + ".part").rename(p); return f"{ty} {len(q)} in {time.time() - t:.0f}s"
def read(ty, have):
    t = pq.read_table(RAW / f"find_{ty}.parquet"); g = shapely.get_coordinates(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))); x, y = region.proj(g[:, 0], g[:, 1])
    k = np.array([f"{int(a)}_{int(b)}" in have for a, b in zip(x // C, y // C)]); return t.drop(["geometry", "bbox"]).filter(k).to_pylist(), np.round(np.column_stack([x, y])[k]).astype("i4")
TOWN = {"Mclean": "McLean", "Hyattsville Pg": "Hyattsville"}
def proper(s):     # the District writes part of its names in capitals
    return " ".join(re.sub(r"\d+(ST|ND|RD|TH)$", lambda m: m[0].lower(), w) if w[:1].isdigit() else w.capitalize() if len(w) > 1 and w.isupper() else w for w in s.split())
def addresses(have):
    R, P = read("address", have); G = {}
    for r, p in zip(R, P):
        m = re.match(r"\d+", r["number"] or "")
        if not m or not 0 < int(m[0]) < 65536 or not r["street"]: continue
        G.setdefault((proper(r["street"]), TOWN.get(r["postal_city"], r["postal_city"] or "Washington")), {}).setdefault(int(m[0]), []).append(p)     # flats of one building share a number
    S, T = sorted({s for s, _ in G}), sorted({c for _, c in G}); si, ti = {s: i for i, s in enumerate(S)}, {c: i for i, c in enumerate(T)}; K = sorted(G); num, xy = [], []
    for k in K:
        for n, v in sorted(G[k].items()): num.append(n); xy.append(v[0] if len(v) == 1 else np.array(v)[np.argmin(np.abs(np.array(v) - np.median(v, axis=0)).sum(1))])
    d = lambda a, t: np.diff(np.asarray(a, "i8"), axis=0, prepend=np.zeros_like(a[:1])).astype(t)     # wraps at 16 bits, and so does the page
    return dict(s=np.array([si[s] for s, _ in K]).astype("<u2"), t=np.array([ti[c] for _, c in K]).astype("u1"), c=np.array([len(G[k]) for k in K]).astype("<u2"), a=split(d(np.array(num), "<i2")), q=split(d(np.array(xy), "<i2").T.copy())), S, T, len(num)
def known(have):
    R, P = read("place", have); seen = {}; out = []
    for r, p in sorted(zip(R, P), key=lambda q: -(q[0]["confidence"] or 0)):
        n = " ".join(((r["names"] or {}).get("primary") or "").split()); k = OF.get(r["basic_category"])
        if k is None or r["operating_status"] == "permanently_closed" or (r["confidence"] or 0) < .7 or not 2 < len(n) <= 60 or not re.search("[A-Za-z]", n) or re.search(r"(?i)\b(condominiums?|apartments?|llc|inc)\b", n): continue
        if any(np.abs(p - o).max() < 150 for o in seen.get(n.lower(), [])): continue
        seen.setdefault(n.lower(), []).append(p); out.append((n, k, p))
    out.sort(key=lambda q: q[0]); return dict(pk=np.array([k for _, k, _ in out]).astype("u1"), pq=split(np.array([p for *_, p in out]).astype("<i2").T.copy())), [n for n, *_ in out], Counter(list(SHOW)[k] for _, k, _ in out)
if __name__ == "__main__":
    with ThreadPoolExecutor(2) as ex:
        for r in ex.map(get, KIND): print(r, flush=True)
    I = json.loads((OUT / "index.json").read_text()); A, S, T, n = addresses(I["cells"]); B, names, c = known(I["cells"]); pack("find", A | B, dict(streets=S, towns=T, places=names, kinds=list(SHOW)))
    I["find"] = hash8(OUT / "find.bin.gz"); (OUT / "index.json").write_text(json.dumps(I, ensure_ascii=False, separators=(",", ":")))
    out = dict(addresses=n, address_streets=len(S), towns=len(T), places=len(names), places_by_kind=dict(c.most_common()), kb=round((OUT / "find.bin.gz").stat().st_size / 1000)); (ROOT / "results" / "find.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n"); print(json.dumps(out, ensure_ascii=False)); print(T)
