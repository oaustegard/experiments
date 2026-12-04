"""Simulated ProteinXI-like panel and the simulator's ground truth.

Assay names follow ProteinXI Human Discovery 400 assays listed on MSD's 2026 posters. Baseline
concentrations are typical plasma values (pg/mL), rounded; they only need to be plausible.

Everything in TRUTH is visible to the simulator and the scorer, never to the pipeline or the LLM.
The pipeline's knowledge base is modules.yaml, which differs from TRUTH on purpose.
"""

# name, dilution plate, baseline median pg/mL, biological SD (log10), fraction below LLOD at baseline
ASSAYS = [
    # interferon / T-cell axis
    ("MIG-CXCL9", "40X", 500, 0.25, 0.0),
    ("IP-10-CXCL10", "2X", 150, 0.22, 0.0),
    ("I-TAC-CXCL11", "2X", 60, 0.25, 0.02),
    ("IFN-g", "2X", 5, 0.30, 0.30),
    ("Galectin-9", "40X", 5000, 0.15, 0.0),
    ("IL-18BP", "40X", 3000, 0.15, 0.0),
    ("BAFF", "2X", 800, 0.15, 0.0),
    ("B2M", "16000X", 2e6, 0.10, 0.0),
    ("TNF-RII", "800X", 5000, 0.12, 0.0),
    ("PD-L1 epitope 1", "2X", 60, 0.20, 0.05),
    ("IL-2Ra", "40X", 1500, 0.15, 0.0),
    ("TNF-RI", "800X", 1500, 0.12, 0.0),
    ("CD163", "16000X", 5e5, 0.15, 0.0),
    # platelet
    ("PF-4-CXCL4", "800X", 1e4, 0.30, 0.0),
    ("NAP-2-CXCL7", "16000X", 1e5, 0.25, 0.0),
    ("RANTES", "800X", 2e4, 0.30, 0.0),
    ("CD40L soluble", "2X", 300, 0.30, 0.02),
    ("PDGF-A-B", "2X", 500, 0.35, 0.02),
    ("PDGF-C", "2X", 200, 0.25, 0.05),
    # red cells
    ("CA1", "16000X", 1e5, 0.25, 0.0),
    ("PRDX-1", "40X", 5000, 0.30, 0.05),
    ("PRDX-6", "40X", 2000, 0.30, 0.05),
    # neutrophils
    ("MPO", "800X", 2e4, 0.25, 0.0),
    ("Proteinase 3", "800X", 2e4, 0.25, 0.0),
    ("Elastase-2", "800X", 2e4, 0.25, 0.0),
    ("Calprotectin", "16000X", 5e5, 0.25, 0.0),
    ("NGAL-LCN2", "16000X", 8e4, 0.15, 0.0),
    # kidney
    ("Cystatin C", "16000X", 8e5, 0.10, 0.0),
    ("GDF-15", "40X", 800, 0.20, 0.0),
    ("HAVCR1-KIM-1", "2X", 100, 0.25, 0.05),
    ("FGF-23", "2X", 50, 0.25, 0.05),
    # adipokines and metabolism
    ("Leptin", "800X", 1e4, 0.30, 0.0),
    ("Adiponectin", "16000X", 8e6, 0.20, 0.0),
    ("Resistin", "800X", 1e4, 0.20, 0.0),
    ("FABP4", "800X", 2e4, 0.25, 0.0),
    ("IGFBP-1", "800X", 2e4, 0.35, 0.0),
    ("IGFBP-2", "16000X", 2e5, 0.20, 0.0),
    ("IGFBP-3", "16000X", 3e6, 0.10, 0.0),
    ("FGF-21", "40X", 200, 0.35, 0.05),
    ("GLP-1 total", "2X", 20, 0.30, 0.20),
    ("Glucagon", "2X", 40, 0.30, 0.10),
    # acute phase and innate inflammation
    ("SAA", "16000X", 5e6, 0.30, 0.0),
    ("IL-6", "2X", 2, 0.30, 0.15),
    ("LBP", "16000X", 1e7, 0.15, 0.0),
    ("CD14", "16000X", 1.5e6, 0.10, 0.0),
    ("Pentraxin 3", "40X", 2000, 0.20, 0.0),
    ("YKL-40", "800X", 4e4, 0.25, 0.0),
    ("IL-1Ra", "2X", 300, 0.25, 0.0),
    ("IL1RL1-ST2", "800X", 2e4, 0.20, 0.0),
    ("MCP-1", "2X", 200, 0.15, 0.0),
    ("IL-8", "2X", 5, 0.30, 0.02),
    ("G-CSF", "2X", 20, 0.30, 0.05),
    ("M-CSF", "40X", 300, 0.15, 0.0),
    ("GRO-a", "2X", 50, 0.30, 0.0),
    # low-abundance cytokines
    ("IL-1b", "2X", 0.1, 0.30, 0.50),
    ("TNF-a", "2X", 1.5, 0.20, 0.05),
    ("IL-2", "2X", 0.2, 0.30, 0.60),
    ("IL-4", "2X", 0.05, 0.30, 0.70),
    ("IL-5", "2X", 0.5, 0.30, 0.30),
    ("IL-13", "2X", 0.8, 0.30, 0.40),
    ("IL-10", "2X", 0.4, 0.30, 0.25),
    ("IL-12p70", "2X", 0.1, 0.30, 0.60),
    ("IL-17A", "2X", 1.0, 0.30, 0.20),
    ("IL-17C", "2X", 0.5, 0.30, 0.40),
    ("IL-17E-IL-25", "2X", 2.0, 0.30, 0.50),
    ("IL-21", "2X", 0.3, 0.30, 0.60),
    ("IL-23", "2X", 2.0, 0.30, 0.50),
    ("IL-31", "2X", 0.3, 0.30, 0.60),
    ("IL-33", "2X", 1.0, 0.30, 0.50),
    ("IL-3", "2X", 0.05, 0.30, 0.80),
    ("IL-9", "2X", 0.2, 0.30, 0.60),
    ("IL-7", "2X", 5, 0.20, 0.05),
    ("IL-15", "2X", 2, 0.20, 0.05),
    ("GM-CSF", "2X", 0.1, 0.30, 0.60),
    ("IFN-b", "2X", 0.3, 0.30, 0.70),
    ("TSLP", "2X", 0.5, 0.30, 0.60),
    ("IL-1a", "2X", 0.2, 0.30, 0.60),
    ("TNF-b", "2X", 0.5, 0.30, 0.40),
    ("IL-29-IFN-L1", "2X", 5, 0.30, 0.50),
    # chemokines
    ("MIP-1a", "2X", 20, 0.25, 0.05),
    ("MIP-1b", "2X", 60, 0.20, 0.0),
    ("MIP-3a", "2X", 10, 0.30, 0.10),
    ("MIP-3b", "2X", 100, 0.25, 0.0),
    ("Eotaxin", "2X", 100, 0.20, 0.0),
    ("Eotaxin-2", "40X", 500, 0.25, 0.0),
    ("Eotaxin-3", "2X", 20, 0.30, 0.10),
    ("MCP-4", "2X", 50, 0.20, 0.0),
    ("MDC", "40X", 800, 0.20, 0.0),
    ("TECK-CCL25", "40X", 500, 0.20, 0.0),
    ("CTACK", "40X", 800, 0.20, 0.0),
    ("SDF-1a", "40X", 2000, 0.15, 0.0),
    ("Fractalkine", "40X", 500, 0.20, 0.0),
    ("BCA-1-BLC", "2X", 50, 0.25, 0.0),
    # angiogenesis and extracellular matrix
    ("VEGF-A", "2X", 50, 0.25, 0.05),
    ("VEGF-C", "40X", 400, 0.20, 0.0),
    ("VEGF-D", "40X", 500, 0.20, 0.0),
    ("Ang-2", "40X", 2000, 0.20, 0.0),
    ("Tie-2", "800X", 2e4, 0.12, 0.0),
    ("MMP-1", "40X", 3000, 0.30, 0.0),
    ("MMP-2", "16000X", 2e5, 0.10, 0.0),
    ("MMP-3", "800X", 1e4, 0.25, 0.0),
    ("MMP-7", "40X", 2000, 0.20, 0.0),
    ("MMP-9 total", "800X", 5e4, 0.30, 0.0),
    ("TIMP-1", "16000X", 1e5, 0.12, 0.0),
    ("TIMP-2", "16000X", 8e4, 0.10, 0.0),
    ("ICAM-1", "16000X", 3e5, 0.15, 0.0),
    ("VCAM-1", "16000X", 6e5, 0.12, 0.0),
    ("E-Selectin", "800X", 3e4, 0.20, 0.0),
    ("Osteopontin", "800X", 3e4, 0.20, 0.0),
    ("Galectin-3", "40X", 6000, 0.15, 0.0),
    ("Endostatin", "16000X", 8e4, 0.12, 0.0),
    # iron and red-cell production
    ("Ferritin", "16000X", 1e5, 0.35, 0.0),
    ("Hepcidin", "800X", 1e4, 0.35, 0.0),
    ("EPO", "2X", 80, 0.20, 0.0),
    # neuro
    ("Neurofilament L", "2X", 12, 0.20, 0.0),
    ("GFAP", "2X", 100, 0.25, 0.0),
    ("Tau total", "2X", 2, 0.30, 0.30),
    ("S100B", "2X", 40, 0.25, 0.02),
    ("Calbindin", "40X", 3000, 0.30, 0.02),
    # epithelial / tumor-shed
    ("EGFR", "800X", 5e4, 0.10, 0.0),
    ("Ep-CAM", "2X", 50, 0.30, 0.30),
    ("HE4-WFDC2", "40X", 1000, 0.20, 0.0),
    ("Mesothelin soluble", "800X", 2e4, 0.20, 0.0),
    ("CA9", "2X", 100, 0.30, 0.20),
]

NAMES = [a[0] for a in ASSAYS]

# Loadings in log10 units per unit of each latent factor.
#   kidney  K = (85 - eGFR) / 15          age  A = (age - 60) / 10
#   bmi     B = (BMI - 27) / 5            female F = 1 for women
#   platelet P (site B mean 1.2)          hemolysis H (0 for most, 1-3 in ~8%)
#   inflam  I ~ N(0, 1)                   disease D = 1 for cases in the signal scenario
LOADINGS = {
    "K": {"Cystatin C": 0.10, "B2M": 0.10, "TNF-RI": 0.09, "TNF-RII": 0.09, "GDF-15": 0.10,
          "HAVCR1-KIM-1": 0.10, "FGF-23": 0.10, "NGAL-LCN2": 0.07, "IL-18BP": 0.04, "Leptin": 0.04,
          "Adiponectin": 0.05, "Resistin": 0.05, "FABP4": 0.08, "IL1RL1-ST2": 0.03, "IGFBP-1": 0.05,
          "Endostatin": 0.05, "Osteopontin": 0.04},
    "A": {"GDF-15": 0.08, "Neurofilament L": 0.10, "MIG-CXCL9": 0.04, "Cystatin C": 0.03, "B2M": 0.02,
          "IGFBP-2": 0.04, "Osteopontin": 0.03, "GFAP": 0.05},
    "B": {"Leptin": 0.20, "Adiponectin": -0.08, "FABP4": 0.10, "IL-1Ra": 0.06, "SAA": 0.05,
          "Resistin": 0.03, "IGFBP-1": -0.10, "IGFBP-2": -0.08, "FGF-21": 0.08},
    "F": {"Leptin": 0.25, "Adiponectin": 0.10, "Cystatin C": -0.03, "GDF-15": -0.03, "FABP4": 0.08},
    "P": {"PF-4-CXCL4": 0.35, "NAP-2-CXCL7": 0.30, "RANTES": 0.25, "CD40L soluble": 0.25,
          "PDGF-A-B": 0.30, "PDGF-C": 0.15, "MMP-9 total": 0.08, "VEGF-A": 0.10},
    "H": {"CA1": 0.35, "PRDX-1": 0.35, "PRDX-6": 0.30},
    "I": {"SAA": 0.20, "IL-6": 0.12, "LBP": 0.06, "CD14": 0.03, "Pentraxin 3": 0.06, "YKL-40": 0.06,
          "IL-1Ra": 0.06, "IL1RL1-ST2": 0.05, "Hepcidin": 0.10, "Ferritin": 0.06, "GDF-15": 0.04,
          "TNF-RII": 0.02, "IP-10-CXCL10": 0.05, "MCP-1": 0.04, "IL-8": 0.05, "G-CSF": 0.06},
    "D": {"MIG-CXCL9": 0.20, "IP-10-CXCL10": 0.18, "I-TAC-CXCL11": 0.15, "Galectin-9": 0.08,
          "IL-18BP": 0.08, "BAFF": 0.07, "B2M": 0.04, "TNF-RII": 0.05, "PD-L1 epitope 1": 0.10,
          "IL-2Ra": 0.07, "CD163": 0.05, "IFN-g": 0.10},
    # renal scenario: tubular injury in cases, beyond what their lower eGFR explains
    "R": {"HAVCR1-KIM-1": 0.25, "NGAL-LCN2": 0.15, "FGF-23": 0.10, "Osteopontin": 0.08},
}

# Truth sets the scorer uses.
TRUTH = {
    "interferon_core": ["MIG-CXCL9", "IP-10-CXCL10", "I-TAC-CXCL11"],
    "interferon_all": list(LOADINGS["D"]),
    "kidney": [n for n, w in LOADINGS["K"].items() if w >= 0.07],
    "platelet": [n for n, w in LOADINGS["P"].items() if w >= 0.15],
    "hemolysis": list(LOADINGS["H"]),
    "renal_core": ["HAVCR1-KIM-1", "NGAL-LCN2"],
}
