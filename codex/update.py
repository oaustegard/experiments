#!/usr/bin/env python3
"""Weekly incremental codex update: rebuild only the pages whose memories changed.

The full build (README steps 1-8) re-clusters the store, renumbers every topic
and rewrites all 149 pages. This keeps the topics fixed and does three things a
week:

1. Membership. A member that was superseded is replaced by its successor in the
   same topic; one that was deleted with no successor leaves it. Every other live
   memory that no topic holds (new since the last run, or missed) joins the topic
   whose centroid is nearest. Each change marks its topic dirty.
2. Pages. The dirty topics, oldest backlog first and at most --max-pages, get the
   build's writer and verifier prompts (tasks.py) through headless `claude -p`
   Haiku children. The writer is told the page's title so the page keeps its
   subject. A page that fails verification stays dirty for the next run.
3. Output. Each verified page replaces its markdown in the hub
   (codex/pages/<topic>.md and its INDEX.md line) and supersedes its stored
   `CODEX PAGE:` memory, with refs to the memories it cites.

State is private, so it lives in the hub, not here: codex/state/topics.json
(per topic: title, section, related, member ids, centroid, page memory, cited
sessions, backlog) and codex/state/cards.json (session cards from the full
build). Run files go to the hub's gitignored .codex/update-<date>/.

    python3 update.py bootstrap --hub HUB --site codex.json   # once: state from the site data
    python3 update.py run --hub HUB [--max-pages 60] [--max-usd 10] [--commit]
    python3 update.py plan|pages|verify|assemble --hub HUB --work W   # the steps of run
    python3 update.py site --hub HUB --work W --site IN.json --out OUT.json  # patch the site data

Not covered: new work sessions get no cards (pages cite the sessions they cited
before), and new subjects are folded into the nearest topic, so a subject the
store did not have in October gets no page of its own until the next full build.
`run` reports weak fits (memories far from every centroid) and oversize topics,
which are the signal that a full rebuild is due.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import store
import tasks
from cluster import EXCLUDE, tags

_MODEL = []


def embed(ms: list[dict]) -> np.ndarray:
    """cluster.embed with the model loaded once per process."""
    if not _MODEL:
        from model2vec import StaticModel
        _MODEL.append(StaticModel.from_pretrained("minishlab/potion-base-32M"))
    texts_ = [" ".join(t for t in tags(m) if not t.startswith("audit")) + "\n" + m["summary"][:3000] for m in ms]
    v = _MODEL[0].encode(texts_)
    return v / np.linalg.norm(v, axis=1, keepdims=True)

FANOUT = Path("/mnt/skills/user/dispatching-subagents/scripts/headless_fanout.py")
PAGE_PREFIX = "CODEX PAGE:"
CITE = re.compile(r"\[([ms]):([0-9a-f]{8})\]")
# Body text cites as [m:id]; the timeline, open and contradictions lists hold bare "m:id" strings.
CITE_ANY = re.compile(r"\b([ms]):([0-9a-f]{8})\b")
OVERSIZE_CHARS = 200_000
TODAY = tasks.TODAY


# ── store access ──

def rem():
    return store.remembering()


def _q(sql: str, params: list | None = None) -> list[dict]:
    return rem()._exec(sql, params or [])


def statuses() -> dict[str, dict]:
    """Every memory's id and lifecycle fields, without its text."""
    rows = _q("SELECT id, created_at, deleted_at, is_superseded, superseded_by, tags, "
              "substr(summary, 1, 12) AS head FROM memories")
    return {r["id"]: r for r in rows}


def is_live(r: dict) -> bool:
    return not r.get("deleted_at") and str(r.get("is_superseded") or 0) not in ("1", "True")


def eligible(r: dict) -> bool:
    return (is_live(r) and not EXCLUDE & set(tags(r))
            and not (r.get("head") or "").startswith(PAGE_PREFIX[:12]))


def resolve(mid: str, st: dict[str, dict]) -> str | None:
    """Follow superseded_by to the live memory, or None if the chain ends dead."""
    for _ in range(20):
        r = st.get(mid)
        if r is None:
            return None
        if is_live(r):
            return mid
        nxt = r.get("superseded_by")
        if not nxt:
            return None
        mid = nxt if nxt in st else next((i for i in st if i.startswith(nxt)), nxt)
    return None


def texts(ids: list[str]) -> dict[str, dict]:
    out = {}
    for i in range(0, len(ids), 150):
        chunk = ids[i:i + 150]
        rows = _q(f"SELECT id, type, t, created_at, summary, tags FROM memories WHERE id IN "
                  f"({','.join('?' * len(chunk))})", chunk)
        out.update({r["id"]: r for r in rows})
    return out


def page_memories() -> dict[str, str]:
    rows = _q("SELECT id, summary FROM memories WHERE summary LIKE 'CODEX PAGE:%' "
              "AND deleted_at IS NULL AND (is_superseded IS NULL OR is_superseded = 0 OR is_superseded = '0')")
    out = {}
    for r in rows:
        m = re.search(r"topic (t\d+)\)", r["summary"].split("\n", 1)[0])
        if m:
            out[m.group(1)] = r["id"]
    return out


# ── state ──

def state_dir(hub: Path) -> Path:
    return hub / "codex" / "state"


def load_state(hub: Path) -> tuple[dict, dict]:
    d = state_dir(hub)
    return json.loads((d / "topics.json").read_text()), json.loads((d / "cards.json").read_text())


def save_state(hub: Path, state: dict) -> None:
    (state_dir(hub) / "topics.json").write_text(json.dumps(state, indent=0, sort_keys=True) + "\n")


def centroid(ms: list[dict]) -> list[float]:
    v = embed(ms).mean(0)
    v /= np.linalg.norm(v)
    return [round(float(x), 5) for x in v]


# ── bootstrap ──

def bootstrap(hub: Path, site_path: Path) -> int:
    site = json.loads(site_path.read_text())
    st = statuses()
    by_prefix: dict[str, list[str]] = {}
    for i in st:
        by_prefix.setdefault(i[:8], []).append(i)
    pm = page_memories()
    topics, lost = {}, 0
    for p in site["pages"]:
        ids = []
        for pre in p["mem_ids"]:
            full = by_prefix.get(pre, [])
            live = resolve(full[0], st) if len(full) == 1 else None
            if live and eligible(st[live]):
                ids.append(live)
            else:
                lost += 1
        ids = list(dict.fromkeys(ids))
        blob = json.dumps({k: p.get(k) for k in ("summary", "body", "timeline", "open", "contradictions")})
        topics[p["topic"]] = {"title": p["title"], "section": p["section"], "related": p.get("related") or [],
                              "terms": p.get("terms") or [], "ids": ids,
                              "sessions": sorted({i for k, i in CITE_ANY.findall(blob) if k == "s"}),
                              "page_memory": pm.get(p["topic"]), "built": site["meta"].get("built", "2026-10-11"),
                              "dirty_since": None, "pending": 0}
    all_ids = [i for t in topics.values() for i in t["ids"]]
    tx = texts(all_ids)
    sims = []
    for t in topics.values():
        ms = [tx[i] for i in t["ids"] if i in tx]
        t["centroid"] = centroid(ms)
        sims += list(embed(ms) @ np.array(t["centroid"]))
    cards = {k[2:]: {"sid": k[2:], "date": v["date"], "title": v.get("title", ""), "text": v["text"]}
             for k, v in site["sources"].items() if k.startswith("s:")}
    state = {"topics": topics, "weak_fit": round(float(np.percentile(sims, 5)), 4),
             "bootstrapped": TODAY, "runs": []}
    d = state_dir(hub)
    d.mkdir(parents=True, exist_ok=True)
    save_state(hub, state)
    (d / "cards.json").write_text(json.dumps(cards, indent=0, sort_keys=True) + "\n")
    print(json.dumps({"topics": len(topics), "members": len(all_ids), "unresolved_or_ineligible": lost,
                      "cards": len(cards), "weak_fit": state["weak_fit"],
                      "page_memories": sum(1 for t in topics.values() if t["page_memory"])}))
    return 0


# ── plan ──

def plan(hub: Path, work: Path, max_pages: int) -> dict:
    state, cards = load_state(hub)
    topics = state["topics"]
    st = statuses()
    changed: dict[str, int] = {}
    # 1. members that were superseded or deleted
    for name, t in topics.items():
        new_ids = []
        for i in t["ids"]:
            live = resolve(i, st)
            keep = live if live and eligible(st[live]) else None
            if keep != i:
                changed[name] = changed.get(name, 0) + 1
            if keep:
                new_ids.append(keep)
        t["ids"] = list(dict.fromkeys(new_ids))
    # 2. live memories no topic holds
    held = {i for t in topics.values() for i in t["ids"]}
    orphans = sorted((i for i, r in st.items() if eligible(r) and i not in held),
                     key=lambda i: st[i].get("created_at") or "")
    weak = 0
    if orphans:
        tx = texts(orphans)
        ms = [tx[i] for i in orphans if i in tx and (tx[i].get("summary") or "").strip()]
        names = list(topics)
        cent = np.array([topics[n]["centroid"] for n in names])
        sims = embed(ms) @ cent.T
        for m, row in zip(ms, sims):
            j = int(row.argmax())
            topics[names[j]]["ids"].append(m["id"])
            changed[names[j]] = changed.get(names[j], 0) + 1
            weak += float(row[j]) < state["weak_fit"]
    for name, n in changed.items():
        t = topics[name]
        t["pending"] = t.get("pending", 0) + n
        t["dirty_since"] = t.get("dirty_since") or TODAY
    dirty = sorted((n for n, t in topics.items() if t.get("dirty_since")),
                   key=lambda n: (topics[n]["dirty_since"], -topics[n]["pending"]))
    empty = [n for n in dirty if not topics[n]["ids"]]
    chosen = [n for n in dirty if topics[n]["ids"]][:max_pages]
    # 3. writer inputs for the chosen topics
    (work / "pages" / "inputs").mkdir(parents=True, exist_ok=True)
    (work / "pages" / "out").mkdir(parents=True, exist_ok=True)
    tx = texts([i for n in chosen for i in topics[n]["ids"]])
    rows, sizes = [], {}
    for n in chosen:
        t = topics[n]
        ms = sorted((tx[i] for i in t["ids"] if i in tx), key=lambda m: m.get("created_at") or m.get("t") or "")
        t["centroid"] = centroid(ms)
        blocks = [f"=== MEMORY {m['id'][:8]} | {m['type']} | created {(m.get('created_at') or m.get('t') or '')[:10]}"
                  f" | tags: {', '.join(tags(m))}\n{m['summary'].strip()}" for m in ms]
        blocks += [f"=== SESSION {c['sid']} | {c['date']} | {c['title']}\n{c['text']}"
                   for c in (cards.get(s) for s in t.get("sessions", [])) if c]
        f = work / "pages" / "inputs" / f"{n}.txt"
        f.write_text("\n\n".join(blocks))
        sizes[n] = f.stat().st_size
        out = work / "pages" / "out" / f"{n}.json"
        last = blocks[-1].split("|")[0].split()[-1]
        prompt = tasks.WRITER_PROMPT.format(today=TODAY, inp=f.resolve(), n=len(blocks), last=last,
                                            out=out.resolve(), sections="; ".join(f'"{s}"' for s in tasks.SECTIONS))
        prompt = prompt.replace("Then write the page:", f'The previous page for this topic was titled "{t["title"]}". '
                                "Keep that title and that subject; give each source the weight its share of the "
                                "sources warrants.\n\nThen write the page:")
        rows.append({"id": n, "prompt": prompt, "out": str(out.resolve())})
    (work / "pages" / "tasks.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
    (work / "pages" / "schema.json").write_text(json.dumps(tasks.PAGE_SCHEMA))
    save_state(hub, state)
    report = {"date": TODAY, "orphans_assigned": len(orphans), "weak_fits": weak, "members_changed": sum(changed.values()),
              "dirty": len(dirty), "chosen": chosen, "backlog_after": len(dirty) - len(chosen), "empty_topics": empty,
              "oversize": {n: s for n, s in sizes.items() if s > OVERSIZE_CHARS}}
    (work / "plan.json").write_text(json.dumps(report, indent=1))
    return report


def verify_tasks(work: Path) -> int:
    (work / "verified" / "out").mkdir(parents=True, exist_ok=True)
    rows = []
    for page in sorted((work / "pages" / "out").glob("*.json")):
        n = page.stem
        inp = work / "pages" / "inputs" / f"{n}.txt"
        text = inp.read_text()
        out = work / "verified" / "out" / f"{n}.json"
        rows.append({"id": n, "out": str(out.resolve()), "prompt": tasks.VERIFY_PROMPT.format(
            today=TODAY, page=page.resolve(), inp=inp.resolve(), n=text.count("\n=== ") + 1,
            last=text.rsplit("\n=== ", 1)[-1].split("|")[0].split()[-1], out=out.resolve())})
    (work / "verified" / "tasks.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
    (work / "verified" / "schema.json").write_text(json.dumps(tasks.VERIFY_SCHEMA))
    return len(rows)


def fanout(work: Path, wave: str, max_usd: float, concurrency: int) -> int:
    cmd = [sys.executable, str(FANOUT), "run", str(work / wave / "tasks.jsonl"), "--work", str(work / wave / "run"),
           "--schema", str(work / wave / "schema.json"), "--model", "haiku", "--tools", "Read,Write",
           "--concurrency", str(concurrency), "--retries", "1", "--timeout", "900", "--max-usd", str(max_usd)]
    return subprocess.run(cmd, check=False).returncode


def spent(work: Path) -> float:
    total = 0.0
    for wave in ("pages", "verified"):
        f = work / wave / "run" / "ledger.jsonl"
        if f.exists():
            total += sum(json.loads(line).get("cost", 0) for line in f.open() if line.strip())
    return round(total, 4)


# ── assemble ──

def markdown(n: str, t: dict, p: dict, span: tuple[str, str]) -> str:
    parts = [f"# {p['title']}", f"_{p['section']} · {span[0]} to {span[1]} · {len(t['ids'])} memories · topic {n}_",
             p["summary"], p["body"]]
    if p.get("open"):
        parts.append("## Open\n" + "\n".join(f"- {o['item']} {' '.join(f'[{c}]' for c in o.get('cite', []))}"
                                              for o in p["open"]))
    if p.get("contradictions"):
        parts.append("## Unsettled\n" + "\n".join(f"- {o['what']} {' '.join(f'[{c}]' for c in o.get('cite', []))}"
                                                  for o in p["contradictions"]))
    parts.append("Related: " + ", ".join(t.get("related") or []) + "\nTerms: " + ", ".join(p.get("terms") or []))
    return "\n\n".join(parts) + "\n"


def assemble(hub: Path, work: Path) -> dict:
    state, cards = load_state(hub)
    topics = state["topics"]
    r = rem()
    store.BUILD = TODAY
    pages_dir = hub / "codex" / "pages"
    index = (pages_dir / "INDEX.md").read_text().splitlines()
    done, skipped = [], []
    assembled = {}
    for f in sorted((work / "verified" / "out").glob("*.json")):
        n = f.stem
        try:
            p = json.loads(f.read_text())
            assert all(k in p for k in tasks.PAGE_FIELDS) and len(p["body"]) >= 400
        except (json.JSONDecodeError, AssertionError):
            skipped.append(n)
            continue
        t = topics[n]
        tx = texts(t["ids"])
        dates = sorted((m.get("created_at") or m.get("t") or "")[:10] for m in tx.values())
        span = (dates[0], dates[-1])
        (pages_dir / f"{n}.md").write_text(markdown(n, t, p, span))
        line = f"{n}\t{p['section'].split(':')[0]}\t{p['title']}\t{', '.join(p.get('terms') or [])}"
        index = [line if row.split("\t")[0] == n else row for row in index]
        if not any(row.split("\t")[0] == n for row in index):
            index.append(line)
        pd = dict(p, topic=n, n_mem=len(t["ids"]), span=span)
        text = store.compact(pd, {})
        blob = json.dumps({k: p.get(k) for k in ("summary", "body", "timeline", "open", "contradictions")})
        full = {i[:8]: i for i in t["ids"]}
        refs = sorted({full[i] for k, i in CITE_ANY.findall(blob) if k == "m" and i in full})
        if t.get("page_memory"):
            old = _q("SELECT tags FROM memories WHERE id = ?", [t["page_memory"]])
            tg = tags(old[0]) if old else ["codex"]
            tg = [x for x in tg if not re.fullmatch(r"codex-\d{4}-\d{2}-\d{2}", x)] + [f"codex-{TODAY}"]
            mid = str(r.supersede(t["page_memory"], text, "analysis", tags=list(dict.fromkeys(tg)), priority=0))
        else:
            section = p["section"].split()[0].strip(":,").lower()
            mid = str(r.remember(text, "analysis", tags=["codex", f"codex-{TODAY}", f"codex-{section}"], conf=0.7,
                                 priority=0))
        full_mid = next((x["id"] for x in _q("SELECT id FROM memories WHERE id LIKE ?", [mid[:8] + "%"])), mid)
        _q("UPDATE memories SET refs = ? WHERE id = ?", [json.dumps(refs), full_mid])
        t.update(title=p["title"], section=p["section"], terms=p.get("terms") or [], page_memory=full_mid,
                 sessions=sorted({i for k, i in CITE_ANY.findall(blob) if k == "s" and i in cards}),
                 built=TODAY, dirty_since=None, pending=0)
        assembled[n] = dict(pd, related=t.get("related") or [], mem_ids=[i[:8] for i in t["ids"]], verified=True)
        done.append(n)
        save_state(hub, state)
    (pages_dir / "INDEX.md").write_text("\n".join(index) + "\n")
    (work / "assembled.json").write_text(json.dumps(assembled))
    state["runs"] = (state.get("runs") or [])[-25:] + [{"date": TODAY, "built": len(done), "skipped": skipped,
                                                        "usd": spent(work)}]
    save_state(hub, state)
    return {"built": done, "skipped": skipped, "usd": spent(work)}


def site(hub: Path, work: Path, site_in: Path, site_out: Path) -> dict:
    """Patch the site data (Muninn's Codex artifact, codex.json) with the pages this run assembled."""
    _, cards = load_state(hub)
    data = json.loads(site_in.read_text())
    assembled = json.loads((work / "assembled.json").read_text())
    pages = {p["topic"]: i for i, p in enumerate(data["pages"])}
    want = set()
    for n, p in assembled.items():
        blob = json.dumps({k: p.get(k) for k in ("summary", "body", "timeline", "open", "contradictions")})
        want |= {f"{k}:{i}" for k, i in CITE_ANY.findall(blob)} | {f"m:{i}" for i in p["mem_ids"]}
        keep = {k: data["pages"][pages[n]].get(k) for k in ("draft_words",)} if n in pages else {}
        page = {k: v for k, v in p.items() if k not in ("n_mem",)} | {"n_mem": p["n_mem"]} | keep
        if n in pages:
            data["pages"][pages[n]] = page
        else:
            data["pages"].append(page)
    need = sorted(i[2:] for i in want if i.startswith("m:") and i not in data["sources"])
    st = statuses()
    full = [next((x for x in st if x.startswith(i)), None) for i in need]
    tx = texts([x for x in full if x])
    for m in tx.values():
        data["sources"][f"m:{m['id'][:8]}"] = {"kind": "memory", "type": m["type"],
                                               "date": (m.get("created_at") or m.get("t") or "")[:10],
                                               "tags": [x for x in tags(m) if not x.startswith("audit")][:10],
                                               "text": m["summary"]}
    for k in want:
        if k.startswith("s:") and k not in data["sources"] and k[2:] in cards:
            c = cards[k[2:]]
            data["sources"][k] = {"kind": "session", "type": "session", "date": c["date"], "tags": [],
                                  "title": c["title"], "text": c["text"]}
    data["meta"]["updated"] = TODAY
    site_out.write_text(json.dumps(data))
    return {"pages": len(assembled), "sources_added": len(tx)}


def commit(hub: Path, report: dict) -> None:
    git = ["git", "-C", str(hub), "-c", "user.email=oskar@austegard.com", "-c", "user.name=Oskar Austegard"]
    subprocess.run(git + ["pull", "-q", "--rebase", "origin", "main"], check=False)
    subprocess.run(git + ["add", "codex/pages", "codex/state"], check=True)
    msg = (f"codex: weekly update {TODAY}, {len(report['built'])} pages rebuilt\n\n"
           f"Rebuilt: {', '.join(report['built']) or 'none'}. Memories assigned to topics: "
           f"{report['plan']['orphans_assigned']} ({report['plan']['weak_fits']} weak fits). "
           f"Backlog after this run: {report['plan']['backlog_after']} pages. "
           f"Haiku cost: ${report['usd']}.\n")
    if subprocess.run(git + ["diff", "--cached", "--quiet"], check=False).returncode:
        subprocess.run(git + ["commit", "-q", "-m", msg], check=True)
        for _ in range(3):
            if subprocess.run(git + ["push", "-q", "origin", "main"], check=False).returncode == 0:
                return
            subprocess.run(git + ["pull", "-q", "--rebase", "origin", "main"], check=False)
        raise SystemExit("push failed")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["bootstrap", "run", "plan", "pages", "verify", "assemble", "site"])
    ap.add_argument("--hub", type=Path, default=Path("/home/user/claude-workspace"))
    ap.add_argument("--work", type=Path)
    ap.add_argument("--site", type=Path)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--max-pages", type=int, default=60)
    ap.add_argument("--max-usd", type=float, default=10.0)
    ap.add_argument("--concurrency", type=int, default=8)
    ap.add_argument("--commit", action="store_true")
    a = ap.parse_args()
    work = a.work or a.hub / ".codex" / f"update-{TODAY}"
    if a.cmd == "bootstrap":
        return bootstrap(a.hub, a.site)
    if a.cmd == "site":
        print(json.dumps(site(a.hub, work, a.site, a.out)))
        return 0
    steps = {"run": ["plan", "pages", "verify", "assemble"]}.get(a.cmd, [a.cmd])
    report: dict = {}
    for s in steps:
        if s == "plan":
            report["plan"] = (json.loads((work / "plan.json").read_text()) if (work / "plan.json").exists()
                              and a.cmd == "run" else plan(a.hub, work, a.max_pages))
            print(json.dumps(report["plan"]), flush=True)
        elif s == "pages":  # writers get 60% of the budget, verifiers what is left
            fanout(work, "pages", round(a.max_usd * 0.6 - spent(work), 2), a.concurrency)
        elif s == "verify":
            print(f"{verify_tasks(work)} verify tasks", flush=True)
            fanout(work, "verified", round(a.max_usd - spent(work), 2), a.concurrency)
        elif s == "assemble":
            report.update(assemble(a.hub, work))
    if a.cmd == "run":
        report.setdefault("plan", json.loads((work / "plan.json").read_text()))
        if a.commit:
            commit(a.hub, report)
        print("REPORT " + json.dumps({k: report[k] for k in ("built", "skipped", "usd")} |
                                     {"backlog_after": report["plan"]["backlog_after"],
                                      "assigned": report["plan"]["orphans_assigned"],
                                      "weak_fits": report["plan"]["weak_fits"],
                                      "oversize": report["plan"]["oversize"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
