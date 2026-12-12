"""One small int4 graph per loop count, sharing the canonical R2 weight shards.

    python3 loop_graphs.py [--loops 1,2,3,5,...] [--canon DIR] [--keep-fp32]

For each S: export_onnx.py --loops S -> quantize.py (defaults, --no-search) -> relink:
every external-data initializer of the S graph takes location/offset/length from the
canonical initializer of the same name (dims and dtype asserted equal; a name with no
match is an error), and the graph alone is written as basil1b_step_int4_L{S}.onnx next to
the canonical shards. Run it with an interpreter that has `onnx`. The fp32 export and the
throwaway quantized .data are deleted once the graph is written.

The canonical files (basil1b_step_int4.onnx, shards.json, *.bin) are fetched from
https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/basil-1b-int4/ into --canon if absent.
"""
import argparse
import json
import subprocess
import sys
import urllib.request
from pathlib import Path

import onnx
from onnx.external_data_helper import uses_external_data

HERE = Path(__file__).resolve().parent
PUBLIC = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/basil-1b-int4"


def fetch_canon(canon: Path):
    canon.mkdir(parents=True, exist_ok=True)
    for name in ("shards.json", "basil1b_step_int4.onnx"):
        if not (canon / name).exists():
            urllib.request.urlretrieve(f"{PUBLIC}/{name}", canon / name)
    for s in json.loads((canon / "shards.json").read_text())["shards"]:
        if not (canon / s["name"]).exists() or (canon / s["name"]).stat().st_size != s["bytes"]:
            urllib.request.urlretrieve(f"{PUBLIC}/{s['name']}", canon / s["name"])


def ext(t):
    return {e.key: e.value for e in t.external_data}


def keyed(model):
    """{key: initializer} for the external-data initializers of `model`.

    Most keep their name across exports. The weights torch names `onnx::MatMul_<counter>` get a counter that
    shifts with the graph size, so for those the key is (first consuming node's name, input slot): execution
    order puts the first visit of a looped layer first, and node names such as /layers.3/mlp/mlp.0/MatMul_Q
    do not depend on S.
    """
    ext_t = {t.name: t for t in model.graph.initializer if uses_external_data(t)}
    first = {}
    for n in model.graph.node:
        for slot, x in enumerate(n.input):
            if x in ext_t:
                first.setdefault(x, (n.name, slot))
    out = {}
    for name, t in ext_t.items():
        k = name if not name.startswith("onnx::MatMul_") else ("consumer",) + first[name]
        assert k not in out, f"duplicate initializer key {k}"
        out[k] = t
    return out


def relink(s_graph: Path, canon_graph: Path, out: Path):
    """Write `out` = s_graph with every external initializer pointed at the canonical shard bytes."""
    canon = keyed(onnx.load(str(canon_graph), load_external_data=False))
    m = onnx.load(str(s_graph), load_external_data=False)
    n_ext = n_inline = 0
    used = set()
    for k, t in keyed(m).items():
        c = canon.get(k)
        if c is None:
            raise SystemExit(f"external initializer {t.name} ({k}) has no canonical match")
        assert list(t.dims) == list(c.dims) and t.data_type == c.data_type, (t.name, list(t.dims), list(c.dims), t.data_type, c.data_type)
        ci = ext(c)
        assert int(ext(t)["length"]) == int(ci["length"]), (t.name, ext(t)["length"], ci["length"])
        del t.external_data[:]
        for kk in ("location", "offset", "length"):
            e = t.external_data.add()
            e.key, e.value = kk, ci[kk]
        used.add(k)
        n_ext += 1
    n_inline = sum(1 for t in m.graph.initializer if not uses_external_data(t))
    onnx.save(m, str(out))
    return n_ext, n_inline, len(canon) - len(used)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--loops", default="1,2,3,5,6,7,8,9,10,11")
    ap.add_argument("--work", default="/home/user/basil-artifacts")
    ap.add_argument("--canon", default="/home/user/basil-artifacts/canon")
    ap.add_argument("--ckpt", default="/home/user/basil-artifacts/hf")
    ap.add_argument("--keep-fp32", action="store_true")
    a = ap.parse_args()
    work, canon = Path(a.work), Path(a.canon)
    fetch_canon(canon)
    for S in [int(x) for x in a.loops.split(",")]:
        fp32 = work / f"basil1b_step_fp32_L{S}.onnx"
        q = work / f"basil1b_step_int4_L{S}_tmp.onnx"
        out = canon / f"basil1b_step_int4_L{S}.onnx"
        subprocess.run([sys.executable, str(HERE / "export_onnx.py"), "--ckpt", a.ckpt, "--out", str(fp32), "--loops", str(S)], check=True)
        subprocess.run([sys.executable, str(HERE / "quantize.py"), "--src", str(fp32), "--out", str(q), "--no-search"], check=True)
        n_ext, n_inline, unused = relink(q, canon / "basil1b_step_int4.onnx", out)
        print(f"L{S}: {out.name} {out.stat().st_size / 1e6:.2f} MB, {n_ext} external initializers relinked, {n_inline} inline, {unused} canonical tensors unused", flush=True)
        if not a.keep_fp32:
            for f in (fp32, Path(str(fp32) + ".data")):
                f.unlink(missing_ok=True)
        for f in (q, Path(str(q) + ".data")):
            f.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
