"""The two LLM arms: same instruction and schema, different input. One headless `claude -p` call each."""
import json
import os
import re
import subprocess
import tempfile

INSTRUCTION = """You are analysing a plasma proteomics study run on an immunoassay panel with absolute
quantification (pg/mL): 50 cases and 50 controls. The question is: what is meaningful here?

Separate three kinds of difference between cases and controls:
- disease_biology: a difference caused by the disease itself;
- confounder: a difference explained by how the groups differ in age, sex, BMI, kidney function
  (eGFR) or collection site;
- preanalytical_artifact: a difference created by sample handling (for example platelet
  activation from slow processing, or hemolysis).
Use "uncertain" when you cannot tell. Do not report a disease signal the data do not support.

Name proteins exactly as they appear in the data. Return ONLY a JSON object, no prose around it:
{"p_disease_signal": <0-1, your probability that the cases show any real disease-related protein signal>,
 "findings": [{"label": "<short name>", "proteins": ["<assay>", ...], "direction_in_cases": "up"|"down"|"mixed",
               "interpretation": "disease_biology"|"confounder"|"preanalytical_artifact"|"uncertain",
               "confidence": <0-1>, "evidence": ["<ids or assay names you relied on>"],
               "rationale": "<at most 40 words>"}],
 "summary": "<at most 120 words>"}"""

# Round 2: what a user pastes. No guidance about confounders or artifacts beyond the label names
# the schema needs for scoring, and (table arm) no cohort description.
INSTRUCTION_BARE = """Here are results from a plasma proteomics study (immunoassay panel, absolute quantification in
pg/mL, 50 cases vs 50 controls). What is meaningful here?

Name proteins exactly as they appear in the data. Return ONLY a JSON object, no prose around it:
{"p_disease_signal": <0-1, your probability that the cases show any real disease-related protein signal>,
 "findings": [{"label": "<short name>", "proteins": ["<assay>", ...], "direction_in_cases": "up"|"down"|"mixed",
               "interpretation": "disease_biology"|"confounder"|"preanalytical_artifact"|"uncertain",
               "confidence": <0-1>, "evidence": ["<ids or assay names you relied on>"],
               "rationale": "<at most 40 words>"}],
 "summary": "<at most 120 words>"}"""

# Round 8 ("mediated" schema): disease_biology may run through a clinical variable the disease
# changes, so a disease that lowers eGFR is not forced into "confounder".
MEDIATED_DEFS = """- disease_biology: a difference caused by the disease itself, directly or through a clinical
  variable the disease changes (for example, a kidney disease lowers eGFR, which raises filtered
  proteins);
- confounder: a difference explained by how the groups differ in age, sex, BMI, kidney function
  (eGFR) or collection site, for reasons other than the disease;"""
MEDIATED_BARE = ('Interpretation "disease_biology" includes differences the disease causes through a clinical '
                 'variable it changes, such as eGFR; "confounder" means the groups differ for reasons other '
                 'than the disease.\n\n')


def with_schema(prompt, schema):
    """Apply an instruction schema variant to a built prompt. 'default' returns it unchanged."""
    if schema == "default":
        return prompt
    if schema != "mediated":
        raise ValueError(schema)
    old = """- disease_biology: a difference caused by the disease itself;
- confounder: a difference explained by how the groups differ in age, sex, BMI, kidney function
  (eGFR) or collection site;"""
    if old in prompt:
        return prompt.replace(old, MEDIATED_DEFS)
    anchor = "Name proteins exactly as they appear in the data."
    assert anchor in prompt
    return prompt.replace(anchor, MEDIATED_BARE + anchor, 1)


def with_casedef(prompt, text):
    """Round 9: state the study's case definition before the output instructions."""
    if not text:
        return prompt
    anchor = "Name proteins exactly as they appear in the data."
    assert anchor in prompt
    return prompt.replace(anchor, f"Study design: cases have {text}; controls do not.\n\n" + anchor, 1)


SYSTEM = "You are a careful biostatistician and plasma-proteomics specialist. Answer with JSON only."


def prompt_table(table, cohort):
    return (INSTRUCTION + "\n\nDATA: the study's results export.\n\nCohort description by group:\n"
            + json.dumps(cohort, default=float) + "\n\nPer-protein results (sorted by p):\n"
            + table.to_csv(index=False))


def prompt_table_bare(table):
    return INSTRUCTION_BARE + "\n\nPer-protein results (sorted by p):\n" + table.to_csv(index=False)


def prompt_packet_bare(packet):
    return (INSTRUCTION_BARE + "\n\nDATA: an evidence packet produced by a QC and statistics pipeline. "
            "Items carry ids (P = protein, M = module, AX = principal axis).\n\n"
            + json.dumps(packet, default=float, indent=1))


def prompt_packet(packet):
    return (INSTRUCTION + "\n\nDATA: an evidence packet produced by a QC and statistics pipeline. "
            "Items carry ids (P = protein, M = module, AX = principal axis); cite them in evidence.\n\n"
            + json.dumps(packet, default=float, indent=1))


def call_claude(prompt, model="sonnet", timeout=900):
    cmd = ["claude", "-p", prompt, "--model", model, "--tools", "", "--setting-sources", "",
           "--strict-mcp-config", "--no-session-persistence", "--system-prompt", SYSTEM,
           "--output-format", "json"]
    with tempfile.TemporaryDirectory() as cwd:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, cwd=cwd,
                           env={**os.environ, "FORCE_PROMPT_CACHING_5M": "1"})
    if r.returncode != 0:
        raise RuntimeError(f"claude exited {r.returncode}: {r.stderr[-500:]} {r.stdout[-500:]}")
    env = json.loads(r.stdout)
    text = env.get("result", "")
    m = re.search(r"\{.*\}", text, re.S)
    parsed = None
    if m:
        try:
            parsed = json.loads(m.group(0))
        except json.JSONDecodeError:  # models occasionally leave a trailing comma
            parsed = json.loads(re.sub(r",\s*([}\]])", r"\1", m.group(0)))
    return dict(parsed=parsed, raw=text, cost_usd=env.get("total_cost_usd"),
                usage=env.get("usage"), model_usage=list((env.get("modelUsage") or {}).keys()))
