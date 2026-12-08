"""Build data/hier.json: two concept hierarchies for the 696 MSD concepts.

mesh: ancestors of each fixture concept's MeSH descriptor, from the MeSH tree (NLM SPARQL endpoint,
      id.nlm.nih.gov). Only the 130 fixture concepts carry a MeSH descriptor (concepts.tsv).
hgnc: HGNC gene groups of each HGNC-mapped concept (hgnc.txt gene_group_id) and their parent groups
      (genefamily_db_tables/hierarchy.csv), so it covers 517 of the 696 concepts.

Depth = edges from the concept: a concept's own group/descriptor parent is depth 1.
Output: {"mesh": {cid: [[node, depth], ...]}, "hgnc": {...}, "mesh_tn": {node: [tree numbers]}}
"""
import csv, json, time, urllib.parse, urllib.request
from collections import defaultdict
from lib import HERE, FIX, vocab, concept_ids

D = HERE / "data"
cids = concept_ids(); V = vocab()
concepts = list(csv.DictReader(open(FIX / "data" / "concepts.tsv"), delimiter="\t"))


def sparql(q):
    u = "https://id.nlm.nih.gov/mesh/sparql?" + urllib.parse.urlencode({"query": q, "format": "JSON", "limit": 10000})
    for a in range(4):
        try:
            return json.load(urllib.request.urlopen(u, timeout=120))["results"]["bindings"]
        except Exception as e:
            print("retry", a, e); time.sleep(2 ** a)
    raise SystemExit("sparql failed")


PFX = "PREFIX meshv: <http://id.nlm.nih.gov/mesh/vocab#>\nPREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\n"
# --- MeSH: tree numbers of each concept descriptor
labels = sorted({c["mesh"] for c in concepts if c["mesh"]})
tn_of = defaultdict(set)
for i in range(0, len(labels), 40):
    vals = " ".join(json.dumps(l) + "@en" for l in labels[i:i + 40])
    for b in sparql(PFX + "SELECT DISTINCT ?l ?tn WHERE { VALUES ?l { %s } ?d rdfs:label ?l . ?d meshv:treeNumber ?tn }" % vals):
        tn_of[b["l"]["value"]].add(b["tn"]["value"].rsplit("/", 1)[-1])
    time.sleep(0.4)
missing = [l for l in labels if l not in tn_of]
print("mesh descriptors", len(labels), "with tree numbers", len(tn_of), "missing", missing)
anc_tns = sorted({".".join(t.split(".")[:k]) for ts in tn_of.values() for t in ts for k in range(1, len(t.split(".")))})
lab_of_tn = {}
for i in range(0, len(anc_tns), 40):
    vals = " ".join("<http://id.nlm.nih.gov/mesh/%s>" % t for t in anc_tns[i:i + 40])
    for b in sparql(PFX + "SELECT DISTINCT ?tn ?l WHERE { VALUES ?tn { %s } ?d meshv:treeNumber ?tn . ?d rdfs:label ?l }" % vals):
        lab_of_tn[b["tn"]["value"].rsplit("/", 1)[-1]] = b["l"]["value"]
    time.sleep(0.4)
mesh, mesh_tn = {}, defaultdict(set)
for c in concepts:
    if not c["mesh"] or c["mesh"] not in tn_of:
        continue
    best = {}
    for t in tn_of[c["mesh"]]:
        seg = t.split(".")
        for k in range(1, len(seg)):
            a = ".".join(seg[:k]); node = lab_of_tn.get(a)
            if node is None or node == c["mesh"]:
                continue
            d = len(seg) - k; mesh_tn[node].add(a)
            best[node] = min(best.get(node, 99), d)
    mesh[cids[int(c["idx"])]] = sorted(([n, d] for n, d in best.items()), key=lambda x: (x[1], x[0]))

# --- HGNC gene groups
hg = {r["hgnc_id"]: r for r in csv.DictReader(open(D / "hgnc.txt"), delimiter="\t")}
fam = {r["id"]: r["name"] for r in csv.DictReader(open(D / "family.csv"))}
par = defaultdict(set)
for r in csv.DictReader(open(D / "hierarchy.csv")):
    if r["parent_fam_id"] != r["child_fam_id"]:
        par[r["child_fam_id"]].add(r["parent_fam_id"])
hgnc = {}
for cid in cids:
    h = V["concepts"][cid].get("hgnc")
    if not h or h not in hg or not hg[h]["gene_group_id"]:
        continue
    best, frontier, d = {}, [g for g in hg[h]["gene_group_id"].split("|") if g], 1
    while frontier and d < 8:
        nxt = []
        for g in frontier:
            if g in fam and fam[g] not in best:
                best[fam[g]] = d; nxt += sorted(par.get(g, ()))
        frontier, d = nxt, d + 1
    if best:
        hgnc[cid] = sorted(([n, d] for n, d in best.items()), key=lambda x: (x[1], x[0]))
print("concepts with mesh ancestors", len(mesh), "with hgnc groups", len(hgnc))
json.dump({"mesh": mesh, "hgnc": hgnc, "mesh_tn": {k: sorted(v) for k, v in mesh_tn.items()}},
          open(D / "hier.json", "w"), indent=1)
