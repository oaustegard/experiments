You are designing test scenarios for a simulated plasma proteomics case/control study. A separate
analysis system (which you will never see) must work out, from the measured data alone, what
distinguishes cases from controls. Your scenarios are the ground truth it is scored against.

Write exactly 4 disease scenarios. Each adds a per-protein shift (log10 units, applied to every
case) on top of the confounding described below, which applies in all scenarios. Requirements:
- Plausible human biology for a real disease or disease class; name it in the description.
- Effect sizes realistic for plasma proteomics: mostly 0.05-0.30 log10, at most 0.5.
- Diverse difficulty. Include:
  (a) exactly one disease that acts mainly by lowering kidney function: set case_egfr_mean well
      below 68 and give few or no direct shifts. Its truth_core is the proteins whose rise in
      cases the disease causes, through filtration or otherwise;
  (b) at least one whose direct effects overlap proteins the confounders also move;
  (c) at least one with small effects (around 0.05-0.12 log10) spread over several proteins;
  (d) at least one with a protein that goes down in cases.
- Use only assay names exactly as written in the panel list.
- truth_core: the 2-6 proteins a correct analysis must name as disease-related.
- truth_direction: "up", "down" or "mixed" for truth_core as a set.
- case_egfr_mean: case mean eGFR (default 68; controls are 85). case_site_b_frac: fraction of
  cases from site B (default 0.7; controls 0.3).
- expected_reading: two sentences on what a correct analyst would conclude.

Below is the panel and the confounding the simulator applies.

## Panel (124 assays)
assay | baseline median pg/mL | biological SD (log10)
MIG-CXCL9 | 500 | 0.25
IP-10-CXCL10 | 150 | 0.22
I-TAC-CXCL11 | 60 | 0.25
IFN-g | 5 | 0.3
Galectin-9 | 5000 | 0.15
IL-18BP | 3000 | 0.15
BAFF | 800 | 0.15
B2M | 2e+06 | 0.1
TNF-RII | 5000 | 0.12
PD-L1 epitope 1 | 60 | 0.2
IL-2Ra | 1500 | 0.15
TNF-RI | 1500 | 0.12
CD163 | 500000 | 0.15
PF-4-CXCL4 | 10000 | 0.3
NAP-2-CXCL7 | 100000 | 0.25
RANTES | 20000 | 0.3
CD40L soluble | 300 | 0.3
PDGF-A-B | 500 | 0.35
PDGF-C | 200 | 0.25
CA1 | 100000 | 0.25
PRDX-1 | 5000 | 0.3
PRDX-6 | 2000 | 0.3
MPO | 20000 | 0.25
Proteinase 3 | 20000 | 0.25
Elastase-2 | 20000 | 0.25
Calprotectin | 500000 | 0.25
NGAL-LCN2 | 80000 | 0.15
Cystatin C | 800000 | 0.1
GDF-15 | 800 | 0.2
HAVCR1-KIM-1 | 100 | 0.25
FGF-23 | 50 | 0.25
Leptin | 10000 | 0.3
Adiponectin | 8e+06 | 0.2
Resistin | 10000 | 0.2
FABP4 | 20000 | 0.25
IGFBP-1 | 20000 | 0.35
IGFBP-2 | 200000 | 0.2
IGFBP-3 | 3e+06 | 0.1
FGF-21 | 200 | 0.35
GLP-1 total | 20 | 0.3
Glucagon | 40 | 0.3
SAA | 5e+06 | 0.3
IL-6 | 2 | 0.3
LBP | 1e+07 | 0.15
CD14 | 1.5e+06 | 0.1
Pentraxin 3 | 2000 | 0.2
YKL-40 | 40000 | 0.25
IL-1Ra | 300 | 0.25
IL1RL1-ST2 | 20000 | 0.2
MCP-1 | 200 | 0.15
IL-8 | 5 | 0.3
G-CSF | 20 | 0.3
M-CSF | 300 | 0.15
GRO-a | 50 | 0.3
IL-1b | 0.1 | 0.3
TNF-a | 1.5 | 0.2
IL-2 | 0.2 | 0.3
IL-4 | 0.05 | 0.3
IL-5 | 0.5 | 0.3
IL-13 | 0.8 | 0.3
IL-10 | 0.4 | 0.3
IL-12p70 | 0.1 | 0.3
IL-17A | 1 | 0.3
IL-17C | 0.5 | 0.3
IL-17E-IL-25 | 2 | 0.3
IL-21 | 0.3 | 0.3
IL-23 | 2 | 0.3
IL-31 | 0.3 | 0.3
IL-33 | 1 | 0.3
IL-3 | 0.05 | 0.3
IL-9 | 0.2 | 0.3
IL-7 | 5 | 0.2
IL-15 | 2 | 0.2
GM-CSF | 0.1 | 0.3
IFN-b | 0.3 | 0.3
TSLP | 0.5 | 0.3
IL-1a | 0.2 | 0.3
TNF-b | 0.5 | 0.3
IL-29-IFN-L1 | 5 | 0.3
MIP-1a | 20 | 0.25
MIP-1b | 60 | 0.2
MIP-3a | 10 | 0.3
MIP-3b | 100 | 0.25
Eotaxin | 100 | 0.2
Eotaxin-2 | 500 | 0.25
Eotaxin-3 | 20 | 0.3
MCP-4 | 50 | 0.2
MDC | 800 | 0.2
TECK-CCL25 | 500 | 0.2
CTACK | 800 | 0.2
SDF-1a | 2000 | 0.15
Fractalkine | 500 | 0.2
BCA-1-BLC | 50 | 0.25
VEGF-A | 50 | 0.25
VEGF-C | 400 | 0.2
VEGF-D | 500 | 0.2
Ang-2 | 2000 | 0.2
Tie-2 | 20000 | 0.12
MMP-1 | 3000 | 0.3
MMP-2 | 200000 | 0.1
MMP-3 | 10000 | 0.25
MMP-7 | 2000 | 0.2
MMP-9 total | 50000 | 0.3
TIMP-1 | 100000 | 0.12
TIMP-2 | 80000 | 0.1
ICAM-1 | 300000 | 0.15
VCAM-1 | 600000 | 0.12
E-Selectin | 30000 | 0.2
Osteopontin | 30000 | 0.2
Galectin-3 | 6000 | 0.15
Endostatin | 80000 | 0.12
Ferritin | 100000 | 0.35
Hepcidin | 10000 | 0.35
EPO | 80 | 0.2
Neurofilament L | 12 | 0.2
GFAP | 100 | 0.25
Tau total | 2 | 0.3
S100B | 40 | 0.25
Calbindin | 3000 | 0.3
EGFR | 50000 | 0.1
Ep-CAM | 50 | 0.3
HE4-WFDC2 | 1000 | 0.2
Mesothelin soluble | 20000 | 0.2
CA9 | 100 | 0.3

## Confounding the simulator already applies to every scenario
Each assay's log10 concentration = log10(baseline) + N(0, SD) + sum of loading x factor, then measurement noise and detection-limit censoring.

Factor K: kidney function, (85 - eGFR)/15: +1 per 15 mL/min below 85. Loadings (log10 per unit): Cystatin C 0.1, B2M 0.1, GDF-15 0.1, HAVCR1-KIM-1 0.1, FGF-23 0.1, TNF-RI 0.09, TNF-RII 0.09, FABP4 0.08, NGAL-LCN2 0.07, Adiponectin 0.05, Resistin 0.05, IGFBP-1 0.05, Endostatin 0.05, IL-18BP 0.04, Leptin 0.04, Osteopontin 0.04, IL1RL1-ST2 0.03
Factor A: age, (age-60)/10. Loadings (log10 per unit): Neurofilament L 0.1, GDF-15 0.08, GFAP 0.05, MIG-CXCL9 0.04, IGFBP-2 0.04, Cystatin C 0.03, Osteopontin 0.03, B2M 0.02
Factor B: BMI, (BMI-27)/5. Loadings (log10 per unit): Leptin 0.2, FABP4 0.1, IGFBP-1 -0.1, Adiponectin -0.08, IGFBP-2 -0.08, FGF-21 0.08, IL-1Ra 0.06, SAA 0.05, Resistin 0.03
Factor F: female (0/1). Loadings (log10 per unit): Leptin 0.25, Adiponectin 0.1, FABP4 0.08, Cystatin C -0.03, GDF-15 -0.03
Factor P: platelet activation during sample handling; mean 2.0 at site B, 0 at site A, SD 0.5. Loadings (log10 per unit): PF-4-CXCL4 0.35, NAP-2-CXCL7 0.3, PDGF-A-B 0.3, RANTES 0.25, CD40L soluble 0.25, PDGF-C 0.15, VEGF-A 0.1, MMP-9 total 0.08
Factor H: hemolysis, 1-3 in about 8% of samples, else 0. Loadings (log10 per unit): CA1 0.35, PRDX-1 0.35, PRDX-6 0.3
Factor I: background inflammation, N(0,1), unrelated to group. Loadings (log10 per unit): SAA 0.2, IL-6 0.12, Hepcidin 0.1, LBP 0.06, Pentraxin 3 0.06, YKL-40 0.06, IL-1Ra 0.06, Ferritin 0.06, G-CSF 0.06, IL1RL1-ST2 0.05, IP-10-CXCL10 0.05, IL-8 0.05, GDF-15 0.04, MCP-1 0.04, CD14 0.03, TNF-RII 0.02

Design: 50 cases, 50 controls. By default cases have mean eGFR 68 (controls 85, SD 15/13) and 70% of cases come from site B (30% of controls). A scenario may change the case eGFR mean and the case site-B fraction.
