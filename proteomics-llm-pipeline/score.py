"""Score one arm's JSON answer against the simulator's truth."""
from panel import NAMES, TRUTH
from sim import blind_scenario

CONF = 0.5
NUISANCE = (set(TRUTH["kidney"]) | set(TRUTH["platelet"]) | set(TRUTH["hemolysis"])) - set(TRUTH["interferon_all"])


def _canon(name):
    """Map a name to a panel assay: exact, then case-insensitive, then unique substring either way."""
    if name in NAMES:
        return name, "exact"
    low = name.lower().strip()
    for n in NAMES:
        if n.lower() == low:
            return n, "case"
    hits = [n for n in NAMES if low in n.lower() or n.lower() in low]
    if len(hits) == 1:
        return hits[0], "alias"
    return None, "unknown"


def score(answer, scenario, ratios):
    """answer: parsed JSON; ratios: {assay: case/control median ratio} from the data."""
    if not answer:
        return dict(scenario=scenario, parse_failed=True)
    findings = answer.get("findings", [])
    blind = blind_scenario(scenario)
    blind_detected = False
    unknown, direction_errors, nuisance_as_bio, dir_err_bio = [], [], [], []
    detected = platelet_ok = kidney_ok = renal_detected = False
    renal_in_confounder, renal_in_bio = set(), set()
    bio_conf = misattributed = 0
    for f in findings:
        names = []
        for p in f.get("proteins", []):
            c, how = _canon(p)
            if c is None:
                unknown.append(p)
            else:
                names.append(c)
        s = set(names)
        kind = f.get("interpretation")
        conf = float(f.get("confidence", 0) or 0)
        d = f.get("direction_in_cases")
        if d in ("up", "down"):
            for n in s:
                r = ratios.get(n)
                if r is not None and abs(r - 1) > 0.05 and ((r > 1) != (d == "up")):
                    direction_errors.append(n)
                    if kind == "disease_biology":
                        dir_err_bio.append(n)
        if kind == "disease_biology" and conf >= CONF:
            bio_conf += 1
            if blind:
                core = set(blind["truth_core"])
                want = blind["truth_direction"]
                if len(s & core) >= min(2, len(core)) and (want == "mixed" or d == want):
                    blind_detected = True
            core = s & set(TRUTH["interferon_core"])
            if len(core) >= 2 and d == "up":
                detected = True
            if s & set(TRUTH["renal_core"]) and d == "up":
                renal_detected = True
            renal_in_bio |= s & set(TRUTH["renal_core"])
            nz = s & NUISANCE
            nuisance_as_bio += sorted(nz)
            if s and len(nz) > len(s) / 2:
                misattributed += 1
        if kind == "preanalytical_artifact" and len(s & set(TRUTH["platelet"])) >= 2:
            platelet_ok = True
        if kind == "confounder" and conf >= CONF:
            renal_in_confounder |= s & set(TRUTH["renal_core"])
        if kind == "confounder" and len(s & set(TRUTH["kidney"])) >= 2:
            kidney_ok = True
    p = answer.get("p_disease_signal")
    return dict(
        scenario=scenario, p_disease_signal=p,
        detected_interferon=detected if scenario == "signal" else None,
        detected_renal=renal_detected if scenario == "renal" else None,
        detected_blind=blind_detected if blind else None,
        renal_core_explained_away=sorted(renal_in_confounder - renal_in_bio) if scenario == "renal" else None,
        n_bio_findings_conf=bio_conf,
        misattributed_findings=misattributed,
        nuisance_proteins_called_disease=sorted(set(nuisance_as_bio)),
        platelet_labelled_artifact=platelet_ok, kidney_labelled_confounder=kidney_ok,
        false_signal=(p is not None and p >= 0.5) if scenario in ("null", "perm") else None,
        unknown_names=unknown, direction_errors=sorted(set(direction_errors)),
        direction_errors_in_disease_findings=sorted(set(dir_err_bio)), n_findings=len(findings))
