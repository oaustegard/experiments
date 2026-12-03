"""Score PaddleOCR-VL outputs on OmniDocBench element crops: against the ground truth and against the bf16 output.

    python3 run/score.py results/sweep/*.json [--selection out/odb/selection.json] [--base bf16] [--out results/sweep.json]

Metrics, per crop:
  text, title  1 - normalized edit distance after NFKC, markdown heading marks and all whitespace removed
  equation     1 - normalized edit distance of the LaTeX with \\[ \\] / $$ wrappers and whitespace removed
  table        TEDS (tree edit distance similarity, PubTabNet definition) of the OTSL output converted to HTML,
               against the ground-truth HTML with th -> td and thead/tbody stripped; TEDS-S ignores cell content
Agreement with the base scheme: identical token ids, and 1 - normalized edit distance of the text.
"""
import argparse
import json
import re
import unicodedata
from collections import deque
from pathlib import Path

from apted import APTED, Config
from apted.helpers import Tree
from lxml import etree, html
from rapidfuzz.distance import Levenshtein

HERE = Path(__file__).resolve().parent


def ned_sim(a, b):
    if not a and not b:
        return 1.0
    return 1.0 - Levenshtein.normalized_distance(a, b)


def norm_text(s):
    s = unicodedata.normalize("NFKC", s or "")
    s = re.sub(r"^\s*#+\s*", "", s, flags=re.M)
    return re.sub(r"\s+", "", s)


def norm_latex(s):
    s = (s or "").strip()
    for a, b in (("\\[", "\\]"), ("$$", "$$"), ("\\(", "\\)"), ("$", "$")):
        if s.startswith(a) and s.endswith(b) and len(s) >= len(a) + len(b):
            s = s[len(a):len(s) - len(b)]
            break
    return re.sub(r"\s+", "", s)


def otsl_to_html(s):
    """OTSL (<fcel> <ecel> <lcel> <ucel> <xcel> <nl>) to an HTML table; spans come from lcel runs and ucel columns."""
    rows, row = [], []
    for tok, txt in re.findall(r"<(fcel|ecel|lcel|ucel|xcel|nl)>([^<]*(?:<(?!/?(?:fcel|ecel|lcel|ucel|xcel|nl)>)[^<]*)*)", s or ""):
        if tok == "nl":
            rows.append(row)
            row = []
        else:
            row.append((tok, txt.strip()))
    if row:
        rows.append(row)
    if not rows:
        return ""
    width = max(len(r) for r in rows)
    grid = [r + [("ecel", "")] * (width - len(r)) for r in rows]
    out = ["<table>"]
    for r, cells in enumerate(grid):
        out.append("<tr>")
        for c, (tok, txt) in enumerate(cells):
            if tok not in ("fcel", "ecel"):
                continue
            cs = 1
            while c + cs < width and cells[c + cs][0] in ("lcel", "xcel"):
                cs += 1
            rs = 1
            while r + rs < len(grid) and grid[r + rs][c][0] in ("ucel", "xcel"):
                rs += 1
            attr = (f' colspan="{cs}"' if cs > 1 else "") + (f' rowspan="{rs}"' if rs > 1 else "")
            esc = txt.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            out.append(f"<td{attr}>{esc}</td>")
        out.append("</tr>")
    out.append("</table>")
    return "".join(out)


class _Node(Tree):
    def __init__(self, tag, colspan=None, rowspan=None, content=None, *children):
        self.tag, self.colspan, self.rowspan, self.content = tag, colspan, rowspan, content
        self.children = list(children)


class _Cfg(Config):
    def rename(self, a, b):
        if a.tag != b.tag or a.colspan != b.colspan or a.rowspan != b.rowspan:
            return 1.0
        if a.tag == "td" and (a.content or b.content):
            return Levenshtein.normalized_distance(a.content, b.content)
        return 0.0


def _tree(node, structure_only, parent=None):
    if node.tag == "td":
        content = [] if structure_only else list(re.sub(r"\s+", "", node.text_content() or ""))
        n = _Node("td", int(node.attrib.get("colspan", "1")), int(node.attrib.get("rowspan", "1")), content, *deque())
    else:
        n = _Node(node.tag, None, None, None, *deque())
    if parent is not None:
        parent.children.append(n)
    if node.tag != "td":
        for ch in node.getchildren():
            _tree(ch, structure_only, n)
    return n


def teds(pred_html, true_html, structure_only=False):
    if not pred_html or not true_html:
        return 0.0
    fix = lambda h: "<html><body>" + re.sub(r"<(/?)th\b", r"<\1td", h) + "</body></html>"
    parser = html.HTMLParser(remove_comments=True, encoding="utf-8")
    p = html.fromstring(fix(pred_html), parser=parser).xpath("body/table")
    t = html.fromstring(fix(true_html), parser=parser).xpath("body/table")
    if not p or not t:
        return 0.0
    p, t = p[0], t[0]
    for x in (p, t):
        etree.strip_tags(x, "thead", "tbody", "tfoot", "b", "i", "sup", "sub", "span", "div", "br")
    n = max(len(p.xpath(".//*")), len(t.xpath(".//*")))
    d = APTED(_tree(p, structure_only), _tree(t, structure_only), _Cfg()).compute_edit_distance()
    return 1.0 - d / max(1, n)


def score(sel, text):
    c = sel["category"]
    if c in ("text_block", "title"):
        return {"score": ned_sim(norm_text(text), norm_text(sel["gt"]))}
    if c == "equation_isolated":
        return {"score": ned_sim(norm_latex(text), norm_latex(sel["gt"]))}
    if c == "table":
        h = otsl_to_html(text)
        return {"score": teds(h, sel["gt"]), "teds_s": teds(h, sel["gt"], structure_only=True)}
    raise ValueError(c)


def diff_ci(pairs, n=10000, seed=0):
    """Mean of (scheme score - base score) over paired crops, with a 95% bootstrap interval (crops resampled)."""
    import random
    rng = random.Random(seed)
    d = [x - y for x, y in pairs]
    means = sorted(sum(d[rng.randrange(len(d))] for _ in d) / len(d) for _ in range(n))
    return [round(sum(d) / len(d), 4), round(means[int(0.025 * n)], 4), round(means[int(0.975 * n) - 1], 4)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sweeps", nargs="+")
    ap.add_argument("--selection", default=str(HERE.parent / "out" / "odb" / "selection.json"))
    ap.add_argument("--base", default="bf16")
    ap.add_argument("--out")
    a = ap.parse_args()
    sel = {s["id"]: s for s in json.loads(Path(a.selection).read_text())}
    runs, sizes = {}, {}
    for f in a.sweeps:
        d = json.loads(Path(f).read_text())
        sizes.update(d.pop("_sizes", {}))
        for k, r in d.items():
            scheme, cid = k.split("|", 1)
            runs.setdefault(scheme, {})[cid] = r
    base = runs.get(a.base, {})
    base_scores = {cid: score(sel[cid], r["text"])["score"] for cid, r in base.items() if "text" in r}
    cats = ["text_block", "title", "equation_isolated", "table"]
    table = {}
    for scheme, rs in runs.items():
        per = {}
        for cid, r in rs.items():
            s = sel[cid]
            if "error" in r:
                e = {"error": r["error"]}
            else:
                e = score(s, r["text"])
                b = base.get(cid)
                if b and "ids" in b:
                    e["same_ids"] = r["ids"] == b["ids"]
                    e["sim_base"] = ned_sim(r["text"], b["text"])
                e["tokens"], e["seconds"], e["hit_cap"] = len(r["ids"]), r["seconds"], r["hit_cap"]
            e["category"] = s["category"]
            per[cid] = e
        agg = {}
        for c in cats + ["all"]:
            xs = [e for e in per.values() if (c == "all" or e["category"] == c) and "score" in e]
            if not xs:
                continue
            m = lambda k: round(sum(e[k] for e in xs if k in e) / max(1, sum(1 for e in xs if k in e)), 4)
            agg[c] = {"n": len(xs), "score": m("score"), "same_ids": m("same_ids"), "sim_base": m("sim_base"),
                      "hit_cap": sum(e["hit_cap"] for e in xs), "tokens": sum(e["tokens"] for e in xs),
                      "errors": sum(1 for e in per.values() if "error" in e and (c == "all" or e["category"] == c))}
            if c == "table":
                agg[c]["teds_s"] = m("teds_s")
            pairs = [(e["score"], base_scores[cid]) for cid, e in per.items()
                     if "score" in e and cid in base_scores and (c == "all" or e["category"] == c)]
            if scheme != a.base and pairs:
                agg[c]["diff_base"] = diff_ci(pairs)
        table[scheme] = {"agg": agg, "crops": per, "sizes": sizes.get(scheme)}
    hdr = f"{'scheme':40s} " + " ".join(f"{c[:8]:>17s}" for c in cats + ["all"])
    print(hdr)
    for scheme, t in table.items():
        cells = [f"{t['agg'][c]['score']:.3f}/{t['agg'][c]['same_ids']:.2f}/{t['agg'][c]['sim_base']:.3f}" if c in t["agg"] else "-" for c in cats + ["all"]]
        print(f"{scheme:40s} " + " ".join(f"{x:>17s}" for x in cells))
    print("cells: score vs ground truth / share of crops with ids identical to base / text similarity to base")
    if a.out:
        Path(a.out).write_text(json.dumps(table, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
