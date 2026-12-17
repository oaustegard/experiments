"""Select CUAD contracts by type, 15K-45K characters, in title order: first -> eval (tuned on after its first run),
second -> dev (for license, distributor, sponsorship), third -> test (held out: run once, after the pipeline was frozen)."""
import json, re
from pathlib import Path
HERE = Path(__file__).resolve().parent
TYPES = {"license": "License Agreement", "development": "Development Agreement", "endorsement": "Endorsement",
         "distributor": "Distributor Agreement", "maintenance": "Maintenance", "manufacturing": "Manufacturing",
         "service": "Co-Branding", "supply": "Supply", "reseller": "Reseller", "outsourcing": "Outsourcing",
         "sponsorship": "Sponsorship", "marketing": "Marketing", "affiliate": "Affiliate", "franchise": "Franchise"}
DEV = {"license", "distributor", "sponsorship"}

def build():
    data = json.load(open(HERE / "data/CUAD_v1.json"))["data"]
    docs = sorted(((d["title"], d["paragraphs"][0]["context"]) for d in data), key=lambda x: x[0])
    out = {"eval": {}, "dev": {}, "test": {}}
    for t, needle in TYPES.items():
        hits = [(n, c) for n, c in docs if needle.lower() in n.rsplit("_", 1)[-1].lower() and 15000 <= len(c) <= 45000]
        if hits:
            out["eval"][hits[0][0]] = hits[0][1]
        if t in DEV and len(hits) > 1:
            out["dev"][hits[1][0]] = hits[1][1]
        if len(hits) > 2:
            out["test"][hits[2][0]] = hits[2][1]
    d = HERE / "docs"; d.mkdir(exist_ok=True)
    man = {}
    for split, items in out.items():
        for n, c in items.items():
            slug = re.sub(r"\W+", "_", n.split("_")[0]) + "_" + split
            (d / f"{slug}.txt").write_text(c)
            man[slug] = {"split": split, "title": n, "chars": len(c)}
    # Public terms of service and licences fetched by ../terms/fetch.py (sources.json has URL, date and hash).
    src = json.load(open(HERE.parent / "terms/sources.json"))
    for slug, meta in src.items():
        f = HERE.parent / "terms/docs" / f"{slug}.md"
        if f.exists():
            (d / f"{slug}.txt").write_text(f.read_text())
            man[slug] = {"split": "eval", "title": slug, "chars": len(f.read_text()), "source": meta["url"]}
    (HERE / "manifest.json").write_text(json.dumps(man, indent=1))
    return man

if __name__ == "__main__":
    for k, v in build().items(): print(v["split"], k, v["chars"])
