import hashlib
import json
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_pack as mp  # noqa: E402

SP = "/tmp/claude-0/s/594450070967/scratchpad"
MODEL = os.environ.get("ILOGS_MODEL_DIR", f"{SP}/model")
PACK = os.environ.get("ILOGS_PACK_DIR", f"{SP}/pack")


@pytest.fixture(scope="module")
def built():
    m = mp.build_pack(MODEL, PACK, log=lambda *_: None)
    return m, mp.Source(os.path.join(MODEL, "model.safetensors"))


def sha(b):
    return hashlib.sha256(bytes(b)).hexdigest()


def packed_bytes(m, e):
    with open(os.path.join(PACK, e["src"]), "rb") as f:
        f.seek(e["offset"])
        return f.read(e["bytes"])


def source_for(name):
    """(source tensor name, row slice) for a manifest tensor name"""
    if name.startswith("L"):
        l, k = name[1:].split(".", 1)
        return f"l{l}.{k}"
    return name


def test_every_tensor_matches_source(built):
    m, src = built
    n = 0
    for name, e in m["tensors"].items():
        assert e["offset"] % 4 == 0 and e["bytes"] % 4 == 0
        got = packed_bytes(m, e)
        assert len(got) == e["bytes"]
        if name == "rope":
            cos = src.get("rope.cos")[:m["model"]["rope_rows"]].astype(np.int64) & 0xFFFF
            sin = src.get("rope.sin")[:m["model"]["rope_rows"]].astype(np.int64) & 0xFFFF
            want = (cos | (sin << 16)).astype(np.uint32).tobytes()
        elif name.startswith("head.w."):
            r0 = e["row0"]
            want = src.get("head.w")[r0:r0 + e["shape"][0]].tobytes()
        else:
            a = src.get(source_for(name))
            want = a.tobytes() if e["dtype"] == "i8" and a.dtype == np.int8 else a.astype(np.int32).tobytes()
        assert sha(got) == sha(want), name
        n += 1
    assert n > 13 * 20
    assert sum(1 for k in m["tensors"] if k.startswith("head.w.")) == 3
    # head rows are all covered exactly once
    assert sum(e["shape"][0] for k, e in m["tensors"].items() if k.startswith("head.w.")) == 151680


def test_shards(built):
    m, _ = built
    for s in m["shards"]:
        p = os.path.join(PACK, s["file"])
        assert os.path.getsize(p) == s["bytes"]
        assert sha(open(p, "rb").read()) == s["sha256"]
        if s["file"].startswith("head-"):
            assert s["bytes"] <= 64 << 20
    assert os.path.exists(os.path.join(PACK, "manifest.json"))
    assert json.load(open(os.path.join(PACK, "manifest.json")))["format"] == mp.FORMAT


def test_certificates_match_design(built):
    m, _ = built
    g = m["certs"]["global"]
    assert g["qkv_yq_max"] == 1_433_875_492
    assert g["qkv_yk_max"] == 895_080_929
    assert g["qkv_yv_max"] == 27_756
    assert g["o_y_max"] == 429_154_725
    assert g["gu_y_max"] == 197_678_546
    assert g["down_y_max"] == 386_072_587_264
    assert max(c["qkv"]["acc_max_q"] for k, c in m["certs"].items() if k != "global") == 5_020_183
    assert max(c["o"]["acc_max"] for k, c in m["certs"].items() if k != "global") == 9_108_440
    assert max(c["gu"]["acc_max"] for k, c in m["certs"].items() if k != "global") == 6_448_552
    assert g["down_blk_max"] == 675_005
    assert g["gq_abs_max"] <= 16384 and g["gk_abs_max"] <= 16384


class Planted(mp.Source):
    def __init__(self, path, name, fn):
        super().__init__(path)
        self.name, self.fn = name, fn

    def get(self, name):
        a = super().get(name)
        if name == self.name:
            a = a.copy()
            self.fn(a)
        return a


@pytest.mark.parametrize("name,fn", [
    ("l5.qkv.m", lambda a: a.__setitem__(0, 2**31)),            # int64 outside i32
    ("l5.qkv.m", lambda a: a.__setitem__(3, 40000)),            # outside 16384..32639
    ("l2.qk", lambda a: a.__setitem__(4, 12)),                  # SH
    ("l7.Gq", lambda a: a.__setitem__(1, 16385)),               # Gq abs > 16384
    ("l7.Gk", lambda a: a.__setitem__(1, -16385)),
    ("l1.sa", lambda a: a.__setitem__(0, 20)),
    ("l9.qkv.w", lambda a: a.__setitem__((slice(0, 2048), slice(None)), 127)),  # breaks the accumulator and q-column certificates
    ("l4.o.w", lambda a: a.__setitem__((0, 0), -128)),          # -128 weight
])
def test_planted_failure(tmp_path, name, fn):
    src = Planted(os.path.join(MODEL, "model.safetensors"), name, fn)
    with pytest.raises(mp.PackError):
        mp.build_pack(MODEL, str(tmp_path / "out"), src=src, log=lambda *_: None)
    assert not (tmp_path / "out" / "manifest.json").exists()


def test_cli_refuses(tmp_path, monkeypatch):
    monkeypatch.setattr(mp, "build_pack", lambda *a, **k: (_ for _ in ()).throw(mp.PackError("planted")))
    assert mp.main(["x", "a", "b"]) == 1
