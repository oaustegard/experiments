"""Draw the four SVG diagrams in this folder.

    python3 diagrams/make_diagrams.py

Ink boxes are parts the Unity Catalog ontology branch, or a standard tool, already
provides; coral boxes are what this experiment added. Every SVG carries its own
paper background so it reads on GitHub's light and dark themes alike.
"""
from __future__ import annotations

from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
PAPER, INK, CORAL, MUTED, LINE, CARD = "#f5f0e8", "#1e2a4a", "#a8452f", "#66604f", "#d5cfc3", "#fbf8f2"
SANS = "Helvetica, Arial, sans-serif"
MONO = "ui-monospace, Menlo, Consolas, monospace"


class Svg:
    def __init__(self, w: int, h: int, title: str):
        self.w, self.h, self.parts = w, h, []
        self.title = title

    def add(self, s: str) -> None:
        self.parts.append(s)

    def text(self, x, y, s, size=13, color=INK, weight="normal", anchor="start", mono=False, italic=False):
        fam = MONO if mono else SANS
        style = ' font-style="italic"' if italic else ""
        self.add(f'<text x="{x}" y="{y}" font-family="{fam}" font-size="{size}" fill="{color}" '
                 f'font-weight="{weight}" text-anchor="{anchor}"{style}>{escape(s)}</text>')

    def box(self, x, y, w, h, title, lines=(), added=False, title_size=14, line_size=12,
            mono_title=False, fill=CARD):
        stroke = CORAL if added else INK
        sw = 2.2 if added else 1.4
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="{fill}" '
                 f'stroke="{stroke}" stroke-width="{sw}"/>')
        self.text(x + 10, y + 20, title, size=title_size, weight="bold",
                  color=CORAL if added else INK, mono=mono_title)
        for i, ln in enumerate(lines):
            self.text(x + 10, y + 38 + i * (line_size + 4), ln, size=line_size, color=MUTED)

    def frame(self, x, y, w, h, label, sub=""):
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" fill="none" '
                 f'stroke="{LINE}" stroke-width="1.5" stroke-dasharray="6 4"/>')
        self.text(x + 12, y + 20, label, size=13, weight="bold", color=MUTED)
        if sub:
            self.text(x + 12, y + 36, sub, size=11, color=MUTED, italic=True)

    def arrow(self, pts, color=MUTED, dashed=False, label=None, label_at=None, coral=False):
        c = CORAL if coral else color
        d = "M" + " L".join(f"{x},{y}" for x, y in pts)
        dash = ' stroke-dasharray="5 4"' if dashed else ""
        mid = "arrC" if coral else "arr"
        self.add(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="1.5"{dash} marker-end="url(#{mid})"/>')
        if label:
            lx, ly = label_at or pts[len(pts) // 2]
            self.text(lx, ly, label, size=11, color=c, anchor="middle", italic=True)

    def legend(self, x, y):
        self.add(f'<rect x="{x}" y="{y}" width="22" height="14" rx="3" fill="{CARD}" stroke="{INK}" stroke-width="1.4"/>')
        self.text(x + 30, y + 12, "the branch or a standard tool", size=12, color=MUTED)
        self.add(f'<rect x="{x + 230}" y="{y}" width="22" height="14" rx="3" fill="{CARD}" stroke="{CORAL}" stroke-width="2.2"/>')
        self.text(x + 260, y + 12, "added in this experiment", size=12, color=MUTED)

    def save(self, name: str) -> None:
        defs = (f'<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
                f'orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{MUTED}"/></marker>'
                f'<marker id="arrC" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
                f'orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{CORAL}"/></marker></defs>')
        body = "\n".join(self.parts)
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.w} {self.h}" width="{self.w}" '
               f'height="{self.h}" role="img" aria-label="{escape(self.title)}">\n<title>{escape(self.title)}</title>\n'
               f'{defs}\n<rect width="{self.w}" height="{self.h}" fill="{PAPER}"/>\n{body}\n</svg>\n')
        (HERE / name).write_text(svg)


def ecosystem() -> None:
    s = Svg(1040, 600, "The parts of the experiment and how they connect: four sources, a build step, "
                      "the Unity Catalog server, two kinds of MCP server, the answering agent and the judge.")
    s.text(20, 30, "Ecosystem: sources, build, server, agents", size=18, weight="bold")
    s.legend(600, 18)
    # sources
    s.frame(14, 50, 196, 470, "Sources")
    src = [("Muninn memory store", ["4,799 memories after", "tag and secret filters"]),
           ("GitHub", ["93 repositories", "119 Claude skills"]),
           ("experiments repo", ["315-entry index", "104 READMEs"]),
           ("muninn.austegard.com", ["160 blog posts"]),
           ("hub docs", ["20 operating docs"])]
    for i, (t, ls) in enumerate(src):
        s.box(26, 80 + i * 86, 172, 70, t, ls)
    # build
    s.frame(236, 50, 232, 470, "Build", "Python in the cloud session")
    s.box(248, 92, 208, 70, "privacy screen", ["Haiku flags personal data,", "fails closed: 4,391 kept"], added=True)
    s.box(248, 172, 208, 70, "tables", ["11 Parquet tables: parsing,", "regex, Haiku columns"])
    s.box(248, 252, 208, 70, "ontology files", ["Turtle: model + 140 pages;", "markdown snippet folders"])
    s.box(248, 332, 208, 86, "model-built labels", ["entity links (gazetteer,", "GLiNER) · cluster votes ·",
                                                     "page synonyms"], added=True)
    s.box(248, 428, 208, 70, "eval harness", ["32 questions, 5 setups,", "blind Sonnet judge"], added=True)
    s.arrow([(198, 120), (246, 120)])
    for i in range(1, 5):
        y = 115 + i * 86
        s.add(f'<path d="M198,{y} L224,{y}" fill="none" stroke="{MUTED}" stroke-width="1.5"/>')
    s.add(f'<path d="M224,201 L224,459" fill="none" stroke="{MUTED}" stroke-width="1.5"/>')
    s.arrow([(224, 215), (246, 215)])
    s.arrow([(224, 295), (246, 295)])
    s.arrow([(352, 162), (352, 170)])
    # UC server
    s.frame(494, 50, 250, 470, "Unity Catalog, ontology branch", "built in GitHub Actions; run jailed, no network")
    s.box(506, 92, 226, 70, "catalog muninn", ["11 external tables", "7 domains keyed by tags"])
    s.box(506, 172, 226, 86, "knowledge store", ["179 pages: classes, properties,", "relationships, definitions",
                                                  "6,108 snippets in 8 sources"])
    s.box(506, 268, 226, 70, "connectors", ["markdown_folder, csv_glossary", "sync snippets, link tables"])
    s.box(506, 348, 226, 70, "KeywordRanker", ["every term must match,", "no stemming, no page boost"])
    s.box(506, 428, 226, 70, "MCP endpoint", ["ontology_search,", "ontology_get_asset_info"])
    s.arrow([(456, 207), (504, 207)], label="REST", label_at=(480, 200))
    s.arrow([(456, 287), (504, 220)], label="import, sync", label_at=(478, 268))
    # tools
    s.frame(770, 50, 256, 470, "Agent tools and agents")
    s.box(782, 92, 232, 70, "SQL MCP", ["DuckDB over the build's", "Parquet tables, read-only"])
    s.box(782, 182, 232, 86, "hybrid search MCP", ["BM25 + leaf-ir + page lift;", "same tools and result shape;",
                                                    "reads proxied to the server"], added=True)
    s.box(782, 292, 232, 86, "answering agent", ["Haiku or Sonnet, claude -p,", "fresh per question, one of",
                                                  "five tool setups"])
    s.box(782, 410, 232, 70, "judge", ["Sonnet, not told the setup:", "right, half right or wrong"], added=True)
    s.arrow([(732, 463), (760, 463), (760, 350), (780, 350)], label="A3", label_at=(746, 480))
    s.arrow([(732, 450), (756, 450), (756, 240), (780, 240)], coral=True, dashed=True)
    s.arrow([(898, 268), (898, 290)], coral=True, label="A4", label_at=(918, 284))
    s.arrow([(1014, 127), (1022, 127), (1022, 335), (1016, 335)])
    s.arrow([(898, 378), (898, 408)])
    s.text(20, 560, "A0: no tools.  A1: read and grep the raw files.  A2: SQL only.  A3: the branch's MCP + SQL.  "
                    "A4: the hybrid search MCP + SQL.", size=12, color=MUTED)
    s.text(20, 582, "Dashed coral line: the hybrid MCP forwards ontology_get_asset_info and ontology_list_domains "
                    "to the branch's server.", size=12, color=MUTED)
    s.save("ecosystem.svg")


def pipeline() -> None:
    s = Svg(1040, 490, "What each source became: tables for SQL, pages that define terms and rules, and "
                       "snippets of source text, with the privacy funnel for memories.")
    s.text(20, 30, "Data sources and what the build made of them", size=18, weight="bold")
    s.legend(600, 18)
    cols = [(230, "tables (SQL)"), (520, "pages (curated)"), (790, "snippets (source text)")]
    for x, t in cols:
        s.text(x, 70, t, size=14, weight="bold", color=MUTED)
    rows = [
        ("GitHub", "repos, skills",
         ["code.repos (93)", "code.skills (119)"], ["7 classes, 18 properties,", "9 relationships (Turtle)"],
         ["Repository READMEs (45)", "Skills glossary, CSV (119)"]),
        ("experiments", "index + READMEs",
         ["research.experiments (315)", "research.clusters (12)"], ["8 counting conventions", "written by hand"],
         ["Experiment READMEs (104)", "Experiments index (315)"]),
        ("blog", "160 posts",
         ["writing.blog_posts (160)", "writing.post_mentions"], ["8 operating rules", "from the hub docs"],
         ["Muninn blog (160)", "Hub docs (20), Joins (9)"]),
        ("memories", "4,391 after screen",
         ["memory.memories, _tags,", "_mentions; reading.papers"], ["124 codex pages promoted", "from earlier memories"],
         ["Muninn memories", "(3,904 files)"]),
    ]
    for i, (name, sub, tb, pg, sn) in enumerate(rows):
        y = 86 + i * 78
        s.box(20, y, 170, 60, name, [sub], title_size=15)
        s.box(230, y, 250, 60, tb[0], [tb[1]], title_size=13, mono_title=True)
        s.box(520, y, 230, 60, pg[0], [pg[1]], title_size=13)
        s.box(790, y, 230, 60, sn[0], [sn[1]], title_size=13)
        s.arrow([(190, y + 30), (228, y + 30)])
    s.text(20, 70, "source", size=14, weight="bold", color=MUTED)
    y = 86 + 4 * 78 + 16
    s.box(230, y, 250, 60, "mention tables, cluster labels", ["entity linker + Haiku votes"], added=True,
          title_size=13)
    s.box(520, y, 230, 60, "page synonyms", ["Sonnet-written search terms"], added=True, title_size=13)
    s.box(790, y, 230, 60, "split to 32 KiB", ["the branch's snippet cap; 6,108"], title_size=13)
    s.box(20, y, 170, 60, "privacy funnel", ["4,799 → Haiku → 4,391"], added=True, title_size=13)
    s.save("pipeline.svg")


def hybrid() -> None:
    s = Svg(1040, 440, "The hybrid ranker: two BM25 scores and one embedding score per document, each "
                       "standardised, combined with weights, plus a fixed lift for pages.")
    s.text(20, 30, "Hybrid search behind the branch's MCP tool", size=18, weight="bold")
    s.legend(600, 18)
    s.box(20, 170, 150, 70, "query", ["keywords or a", "full question"], title_size=15)
    s.box(210, 70, 220, 86, "tokens", ["NFKC, lowercase; a compound", "is kept and also split;", "stopwords out, Snowball stem"])
    s.box(210, 270, 220, 86, "leaf-ir query vector", ["MongoDB/mdbr-leaf-ir, CPU,", "query prompt; documents", "embedded once, cached"])
    s.box(470, 50, 200, 70, "BM25 head", ["title + synonyms +", "description; any term"], added=True)
    s.box(470, 140, 200, 70, "BM25 body", ["full text; any term", "may match"], added=True)
    s.box(470, 270, 200, 86, "cosine", ["vs head + first 1,500", "characters of body"], added=True)
    s.box(710, 140, 150, 70, "z-score each", ["over all 6,282", "indexed docs"], added=True)
    s.box(710, 250, 150, 112, "combine", ["0.3 × z(head + body)", "+ 0.7 × z(cosine)", "+ 2.0 if a page", "(tuned on dev half)"],
          added=True)
    s.box(890, 170, 136, 112, "top k", ["same JSON as the", "branch's results:", "pages, then", "snippet bodies"])
    s.arrow([(170, 195), (208, 113)])
    s.arrow([(170, 215), (208, 313)])
    s.arrow([(430, 100), (468, 85)])
    s.arrow([(430, 120), (468, 175)])
    s.arrow([(430, 313), (468, 313)])
    s.arrow([(670, 85), (690, 85), (690, 165), (708, 165)])
    s.arrow([(670, 175), (708, 175)])
    s.arrow([(670, 313), (690, 313), (690, 195), (708, 195)])
    s.arrow([(785, 210), (785, 248)])
    s.arrow([(860, 306), (875, 306), (875, 226), (888, 226)])
    s.text(20, 400, "The branch's KeywordRanker, for comparison: one to three keywords, every term must match, "
                    "no stemming, title and synonym", size=12, color=MUTED)
    s.text(20, 418, "matches rank above body matches, and pages get no boost over snippets. A full-sentence "
                    "question returns nothing.", size=12, color=MUTED)
    s.save("hybrid.svg")


def linker() -> None:
    s = Svg(1040, 520, "The entity linker: an alias list matched on token boundaries, a context score for "
                       "ambiguous names, and GLiNER spans used as evidence and as a source of unlinked terms.")
    s.text(20, 30, "Entity linking into the catalog's mention tables", size=18, weight="bold")
    s.legend(600, 18)
    s.box(20, 70, 200, 86, "gazetteer", ["aliases per entity: slug,", "README title, separator", "variants (kokoro demo)"], added=True)
    s.box(20, 176, 200, 70, "text", ["memory, post or", "experiment README"], title_size=15)
    s.box(20, 266, 200, 86, "GLiNER bi-base-v2.0", ["9 labels, threshold 0.3,", "1,600-character chunks,", "cached for 4,655 texts"])
    s.box(260, 120, 220, 86, "longest alias match", ["on token boundaries; a name", "inside a longer identifier", "does not count"], added=True)
    s.box(520, 70, 230, 102, "ambiguous?", ["one common word (one piece", "in the Ettin vocabulary),", "3 characters or fewer,",
                                            "ALLCAPS of a lowercase id"], added=True)
    s.box(520, 196, 230, 70, "distinctive name", ["score 1.0: accept", "spaced variant: 0.8"], added=True)
    s.box(790, 70, 236, 196, "context score", ["start at 0, add:", "backticks  +0.7", "path or file name  +0.6",
                                               "sha, #n or '('  +0.6", "cue word nearby  +0.5",
                                               "GLiNER software span  +0.5", "Capitalised, quoted  +0.3",
                                               "accept at 1.0 (tuned)"], added=True, line_size=12)
    s.box(260, 300, 220, 86, "span string match", ["normalised span text", "= an alias: link", "(span score ≥ 0.7)"], added=True)
    s.box(520, 300, 230, 86, "unlinked terms", ["spans that match nothing,", "ranked by texts: 1,731", "candidate pages"], added=True)
    s.box(790, 300, 236, 86, "mention tables", ["(text, entity kind, entity id,", "method): 6,948 links", "in 3,151 of 4,655 texts"])
    s.box(20, 410, 200, 70, "arXiv ids, tags", ["pattern match; a memory", "tag equal to an alias"], added=True)
    s.arrow([(220, 113), (258, 150)])
    s.arrow([(220, 211), (258, 175)])
    s.arrow([(480, 150), (518, 121)])
    s.arrow([(480, 175), (518, 225)])
    s.arrow([(750, 121), (788, 121)], label="yes", label_at=(769, 113))
    s.arrow([(750, 231), (766, 231), (766, 343), (788, 343)])
    s.arrow([(908, 266), (908, 298)])
    s.arrow([(220, 309), (258, 330)])
    s.arrow([(220, 330), (240, 330), (240, 440), (640, 440), (640, 388)], dashed=True)
    s.arrow([(220, 290), (245, 290), (245, 282), (778, 282), (778, 254), (788, 254)], dashed=True,
            label="evidence", label_at=(500, 277))
    s.arrow([(480, 343), (518, 343)])
    s.arrow([(370, 386), (370, 470), (908, 470), (908, 388)])
    s.arrow([(220, 445), (230, 445), (230, 492), (930, 492), (930, 388)])
    s.save("linker.svg")


if __name__ == "__main__":
    ecosystem()
    pipeline()
    hybrid()
    linker()
    print("wrote", ", ".join(p.name for p in sorted(HERE.glob("*.svg"))))
