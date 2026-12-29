"""Write the two files the walk page adds to models/exact-allpairs/, and upload them.

The page reuses `exact_idx.u32.bin`, `exact_score.f32.bin` and `labels.json` that
`pack_web.py` already put there. It needs two more:

  snippets.txt.gz   the text each row's vector was computed from, one line per row,
                    gzipped (8.5 MB -> 3.5 MB). Built by run/hydrate_snippets.py.
  walk_meta.json    the hop-distance measurements the page quotes, so the prose on the
                    page and the numbers in RESULTS.md come from one file.
"""
import argparse, gzip, json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--snippets", required=True, help="plain snippets.txt from hydrate_snippets.py")
    ap.add_argument("--dest", required=True)
    ap.add_argument("--upload", action="store_true")
    a = ap.parse_args()

    d = Path(a.dest)
    d.mkdir(parents=True, exist_ok=True)
    raw = Path(a.snippets).read_bytes()
    lines = raw.decode("utf-8").split("\n")
    assert lines[-1] == "", "snippets.txt must end with a newline"
    lines = lines[:-1]
    assert len(lines) == 55314, f"{len(lines)} snippet lines, expected 55314"
    assert not any("\r" in ln for ln in lines), "a snippet holds a carriage return"
    (d / "snippets.txt.gz").write_bytes(gzip.compress(raw, 9))

    res = ROOT / "results"
    meta = {
        "built_from": "exact-allpairs/results/{hop_distance,null_rewire,walk_graphs,lonely_alttext}.json",
        "corpus_rows": len(lines),
        "snippet_rule": "whitespace runs to one space, first 200 code points, cut back to the "
                        "last space when that leaves at least 120 — the same text the vector "
                        "was computed from",
        "snippets_missing": sum(1 for ln in lines if not ln),
        "hop_distance": json.loads((res / "hop_distance.json").read_text()),
        "null_rewire": json.loads((res / "null_rewire.json").read_text()),
        "walk_graphs": json.loads((res / "walk_graphs.json").read_text()),
        "lonely_alttext": json.loads((res / "lonely_alttext.json").read_text()),
    }
    (d / "walk_meta.json").write_text(json.dumps(meta, separators=(",", ":")))

    for f in sorted(d.iterdir()):
        print(f"{f.name:22s} {f.stat().st_size:>12,} B")

    if a.upload:
        sys.path.insert(0, str(ROOT.parent.parent / "claude-workspace" / "scripts"))
        from embstore import _put
        ct = {".gz": "application/octet-stream", ".json": "application/json"}
        for f in sorted(d.iterdir()):
            _put(f"models/exact-allpairs/{f.name}", f, ct[f.suffix])
            print("put", f.name, flush=True)


if __name__ == "__main__":
    main()
