"""Rebuild muninn.austegard.com's passage corpus exactly as scripts/build_muninn_kb.py walks and chunks it.

extract_post_chunks / walk_corpus are copied from muninn.austegard.com/scripts/build_muninn_kb.py (without the
embedder) and default_chunker verbatim from remax_kb/pack.py, so chunk ids and chunk text are the ones the
muninn-search-ettin index held for the same files.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup

SITE = Path("/home/user/muninn.austegard.com")
SECTIONS = ("blog", "perch", "scratch", "references")
EXCLUDE_FILES = {"_template.html", "index.html"}
MIN_CHUNK_CHARS = 60
NESTED_SECTIONS = {"references": "*/index.html"}


@dataclass
class Chunk:
    id: str
    text: str
    meta: dict[str, Any]


def default_chunker(text: str, *, source_path: str, target_chars: int = 500) -> list[Chunk]:  # verbatim, remax_kb/pack.py
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    chunks: list[Chunk] = []
    buf = ""

    def flush():
        nonlocal buf
        if buf.strip():
            chunks.append(
                Chunk(
                    id=f"{source_path}#chunk-{len(chunks):04d}",
                    text=buf.strip(),
                    meta={"source_path": source_path},
                )
            )
        buf = ""

    for para in paragraphs:
        pieces: list[str] = []
        cur = ""
        for ch in para:
            cur += ch
            if ch in ".!?":
                pieces.append(cur)
                cur = ""
        if cur:
            pieces.append(cur)

        for s in pieces:
            if not buf:
                buf = s.strip()
            elif len(buf) + len(s) + 1 <= target_chars:
                buf = f"{buf} {s.strip()}"
            else:
                flush()
                buf = s.strip()
        if len(buf) >= target_chars * 0.6:
            flush()
    flush()
    return chunks


def _body_text(soup: BeautifulSoup) -> str:
    for sel in ("article", "main", "body"):
        node = soup.find(sel)
        if not node:
            continue
        for junk in node.find_all(["nav", "footer", "header", "script", "style"]):
            junk.decompose()
        text = node.get_text(separator="\n", strip=True)
        if text:
            return text
    return ""


def extract_post_chunks(html_path: Path, site_root: Path) -> list[Chunk]:
    rel = html_path.relative_to(site_root)
    section = rel.parts[0]
    stem = rel.with_suffix("").relative_to(section).as_posix()
    soup = BeautifulSoup(html_path.read_text(encoding="utf-8"), "html.parser")
    body = _body_text(soup)
    if not body.strip():
        return []
    source_path = f"{section}/{stem}"
    raw_chunks = default_chunker(body, source_path=source_path, target_chars=500)
    out: list[Chunk] = []
    for i, raw in enumerate(raw_chunks):
        if len(raw.text) < MIN_CHUNK_CHARS:
            continue
        out.append(Chunk(id=f"{section}/{stem}#chunk-{i:03d}", text=raw.text, meta={"section": section}))
    return out


def walk_corpus(site_root: Path = SITE):
    for section in SECTIONS:
        sec_dir = site_root / section
        if not sec_dir.is_dir():
            continue
        pattern = NESTED_SECTIONS.get(section)
        if pattern:
            paths = sorted(sec_dir.glob(pattern))
        else:
            paths = [p for p in sorted(sec_dir.glob("*.html")) if p.name not in EXCLUDE_FILES]
        for html_path in paths:
            yield from extract_post_chunks(html_path, site_root)


def published_time(html_path: Path) -> str | None:
    s = BeautifulSoup(html_path.read_text(encoding="utf-8"), "html.parser")
    t = s.find("meta", {"property": "article:published_time"}) or s.find("meta", {"name": "article:published_time"})
    return t["content"].strip() if t and t.get("content") else None


def page_dates(site_root: Path = SITE) -> dict[str, str | None]:
    """Page id (`<section>/<stem>`) -> article:published_time, for every page walk_corpus visits."""
    out = {}
    for section in SECTIONS:
        sec_dir = site_root / section
        if not sec_dir.is_dir():
            continue
        pattern = NESTED_SECTIONS.get(section)
        paths = sorted(sec_dir.glob(pattern)) if pattern else [p for p in sorted(sec_dir.glob("*.html")) if p.name not in EXCLUDE_FILES]
        for p in paths:
            out[f"{section}/{p.relative_to(sec_dir).with_suffix('').as_posix()}"] = published_time(p)
    return out
