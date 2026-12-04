"""Turn the public MGH COVID-19 Olink Explore 1536 release into pipeline inputs.

Source: Filbin et al., Cell Reports Medicine 2021; Mendeley Data nf853r8xsj v2 (CC BY 4.0).
python3 real/prepare_mgh.py <dir with the downloaded xlsx files>
Writes data/real/: npx_d0.csv (Day 0 samples x assays, NPX log2), meta_d0.csv, assays.csv,
truth_covid.csv (the paper's COVID+ vs COVID- model, Supplementary Table 3A posthoc).
Duplicate assay names across Explore panels keep the copy with the fewest values below LOD.
"""
import sys
from pathlib import Path

import pandas as pd

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[1] / "data" / "real"
OUT.mkdir(parents=True, exist_ok=True)
FILES = dict(npx="430eabd8-9b62-4e5f-b7c4-75ac26567c2f.xlsx", meta="e81b51ed-8f29-4f2b-bccc-5b3364341e92.xlsx",
             assays="5cf61188-4534-4e86-9114-72a833bfeddd.xlsx", models="d2f8d12e-ea33-4336-bc86-4ca393adcc93.xlsx")

a = pd.read_excel(SRC / FILES["assays"], sheet_name="2A-Olink-Assay", header=1)
a = a.rename(columns={"OlinkID": "oid", "Assay": "assay", "MissingFreq": "missing_freq", "LOD": "lod",
                      "Panel": "panel"})[["oid", "assay", "panel", "lod", "missing_freq"]]
a = a.sort_values("missing_freq").drop_duplicates("assay").sort_values("oid").reset_index(drop=True)

x = pd.read_excel(SRC / FILES["npx"])
x = x[x.Day.astype(str) == "0"].copy()
x["sample"] = x["Public ID"].str.replace("_D0", "", regex=False)
npx = x.set_index("sample")[a.oid.tolist()]
npx.columns = a.assay.tolist()

m = pd.read_excel(SRC / FILES["meta"], sheet_name=0)
m["sample"] = m["Public ID"].astype(str)
m = m.set_index("sample").loc[npx.index]
meta = pd.DataFrame({"group": m.COVID.map({1: "case", 0: "control"}), "age_cat": m["Age cat"],
                     "bmi_cat": m["BMI cat"].where(m["BMI cat"] != 5), "heart": m.HEART, "lung": m.LUNG,
                     "kidney_disease": m.KIDNEY, "diabetes": m.DIABETES, "hypertension": m.HTN,
                     "immunocompromised": m.IMMUNO, "acuity_max": m["Acuity max"]}, index=npx.index)

t = pd.read_excel(SRC / FILES["models"], sheet_name="posthoc")
t.columns = ["oid", "assay_pub", "contrast", "estimate", "se", "df", "t", "p", "adj_p", "threshold"]
t = t[t.oid.isin(a.oid)].merge(a[["oid", "assay"]], on="oid")[["assay", "oid", "estimate", "p", "adj_p"]]

npx.to_csv(OUT / "npx_d0.csv")
meta.to_csv(OUT / "meta_d0.csv")
a.to_csv(OUT / "assays.csv", index=False)
t.to_csv(OUT / "truth_covid.csv", index=False)
print(f"samples {len(npx)} ({meta.group.value_counts().to_dict()}), assays {npx.shape[1]}, "
      f"truth rows {len(t)}, NaN {int(npx.isna().sum().sum())}")
