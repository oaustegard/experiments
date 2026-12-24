"""Reference recorder for the browser port of Pleias-OCR: runs the unmodified upstream pipeline and writes, per
page, every net call and every intermediate stage as fixtures (format and names: the header of run/fx.mjs).

Upstream is code nobody here wrote, so this runs INSIDE scripts/jail.sh of oaustegard/claude-workspace, from a
checkout of PleIAs/Pleias-OCR that `nobody` can write:

    python3 fxrun/ref.py pages  --work fxrun --ds DS        the page images (needs opb_eval.py beside this file)
    python3 fxrun/ref.py plain  --work fxrun --onnx onnx --tag fp32       markdown and doc, nothing recorded
    python3 fxrun/ref.py plain  --work fxrun --onnx DIR --tag fp16        (det.onnx of DIR: the fp32 one)
    python3 fxrun/ref.py plain  --work fxrun --onnx DIR --tag int8
    python3 fxrun/ref.py record --work fxrun --onnx onnx    fixtures -> fxrun/fx/<page>/
    python3 fxrun/ref.py finish --work fxrun                adds the other weight sets' output, checks that recording
                                                            changed nothing, prints the coverage table

How it records without touching upstream: module attributes are replaced by wrappers that copy arguments and
results, and a line tracer reads the local variables of three functions at marked lines. No value is changed.
"""
from __future__ import annotations

import argparse
import copy
import difflib
import hashlib
import inspect
import json
import shutil
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

PINS = {"opencv": (cv2.__version__, "4.12.0"), "numpy": (np.__version__, "2.2.6"), "onnxruntime": (ort.__version__, "1.31.1")}
for _n, (_got, _want) in PINS.items():
    if _got != _want:
        sys.exit(f"ref.py: {_n} is {_got}, the fixtures need {_want}")

S, O = "sample", "opb"
SAMPLES = {"01": "01_dutch_multicol", "02": "02_korean_table", "03": "03_english_natural_history", "04": "04_japanese_financial_table",
           "05": "05_french_heritage_gazetteer", "06": "06_chinese_statistical_table", "07": "07_arabic_health_table", "08": "08_english_scientific_math"}
# name -> (kind, source, how to make it). ccw: quarter turns; box: x0, y0, x1, y1 of a crop; gain: factor on the gray values
PAGES = {k: (S, v, {}) for k, v in SAMPLES.items()} | {
    "turn90": (S, SAMPLES["05"], {"ccw": 1}), "turn180": (S, SAMPLES["01"], {"ccw": 2}), "turn270": (S, SAMPLES["08"], {"ccw": 3}),
    "strip1": (S, SAMPLES["03"], {"box": [560, 215, 960, 262]}), "strip3": (S, SAMPLES["08"], {"box": [110, 306, 700, 416]}),
    "stripskew": (S, SAMPLES["03"], {"box": [240, 552, 1310, 672]}),        # three slanted lines, which upstream takes for one
    "striphw": (O, "handwriting_samples-fleming_p100989769", {"box": [20, 100, 400, 140]}),
    "vertja": ("made", "vertical_japanese", {}),
    "vertlabel": (O, "tables_derived-PMC2564923.1_doc-p6", {}),
    "handpage": (O, "handwriting_samples-fleming_p100989769", {}), "handpage2": (O, "handwriting_samples-nara_111425715_p10", {}),
    "handmixed": (O, "forms_filled-fv2_86c72c59b4-p2", {}), "amharic": (O, "retypeset-multiling_retypeset_kmlo_am-am_07-p1", {}),
    "hindi": (O, "synth_copies-images_sv73eed85a-p1", {}), "telugu": (O, "multiling_wikisource-te_9091b49d-p306", {}),
    "news": (O, "newspapers-austrian_aze_18950706_p8", {}), "newsdense": (O, "newspapers-loc_sn83016082_1806-05-26_ed1_p1", {}),
    "dim": (O, "bhl_books-CAT109917118578707426_65557100", {}), "dimtext": (S, SAMPLES["05"], {"gain": .55}),
    "land": (O, "realdoc_pages-images_d77b5181_images_dfa4af00-f994-41dd-b737-992c9f535841-p1", {}),
    "formula": (O, "math_old_print-math_wikisource-hilbert_ga1_s279", {}), "formulacont": (O, "olmo_arxiv_math-2503.06377_pg8-p1", {}),
    "fewlines": (O, "blank_pages-nara_54862615_p45", {}), "skew": (O, "rotation_skew-images_rs27346a23_skew12-p1", {}),
    "blank": (O, "blank_pages-bhl_2314827", {}),
    # crops found by trying random ones, for three branches no whole page took
    "stripreread": (O, "handwriting_samples-catt_mss154040168_p8", {"box": [478, 905, 1200, 1038]}),     # fallback 1 through rec_hw_latin
    "turnundone": (O, "synth_exact-ell03-4c-N1", {"box": [898, 240, 1179, 655]}),                       # the page model's turn is taken back
    "handfew": (O, "blank_pages-nara_54862615_p45", {"box": [336, 95, 554, 655]}),                      # LineNet finds fewer than two lines
}


# ---------------------------------------------------------------- pages
def vertical_japanese():
    """No page of the benchmark sample has vertical Japanese: columns set top to bottom, right to left."""
    from PIL import Image, ImageDraw, ImageFont

    font = ImageFont.truetype("/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf", 40)
    text = ("山の朝は早い。日が昇る前に起きて、湯を沸かし、窓を開けると、冷たい空気が部屋に流れ込んでくる。遠くの谷には白い霧がかかり、"
            "川の音だけが静かに聞こえていた。祖父は毎朝この道を歩いて畑へ向かったという。春には梅が咲き、夏には蛍が飛び、秋には柿が赤く実る。"
            "冬になると雪が深く積もり、村の人々は家の中で縄をなったり、古い話を語り合ったりして過ごした。私はその話を聞くのが好きだった。")
    im = Image.new("L", (1100, 1500), 250)
    for k in range(0, len(text), 24):
        x = 960 - 78 * (k // 24)
        for j, c in enumerate(text[k:k + 24]):
            g = Image.new("L", (44, 44), 0)
            stop = c in "、。"                      # a stop sits in the upper right of its square in vertical text
            ImageDraw.Draw(g).text((2 + 22 * stop, 2 - 22 * stop), c, font=font, fill=255)
            im.paste(20, (x, 130 + 50 * j), g)
    return np.asarray(im).copy()


def make_pages(a):
    from opb_eval import gray_page

    (a.work / "in").mkdir(exist_ok=True)
    for name, (kind, src, how) in PAGES.items():
        if a.only and name not in a.only.split(","):
            continue
        if kind == "made":
            g = vertical_japanese()
        elif kind == S:
            g = cv2.imread(f"samples/{src}.jpg", cv2.IMREAD_GRAYSCALE)
        else:
            f = [p for p in (a.ds / "pages").iterdir() if p.stem == src]
            assert len(f) == 1, (src, f)
            g = gray_page(f[0])
        if "box" in how:
            x0, y0, x1, y1 = how["box"]
            g = g[y0:y1, x0:x1]
        if "gain" in how:
            g = (g * how["gain"]).astype(np.uint8)
        g = np.ascontiguousarray(np.rot90(g, how.get("ccw", 0)))
        p = str(a.work / "in" / f"{name}.png")
        cv2.imwrite(p, g)
        assert np.array_equal(cv2.imread(p, cv2.IMREAD_GRAYSCALE), g)
        print(name, g.shape, "p50 p95", *np.percentile(g, (50, 95)))


# ---------------------------------------------------------------- output files
def js(o):
    """Plain JSON of NumPy scalars, arrays, tuples and int-keyed dicts (as [key, value] pairs, in dict order)."""
    if isinstance(o, dict):
        return {k: js(v) for k, v in o.items()} if all(isinstance(k, str) for k in o) else [[js(k), js(v)] for k, v in o.items()]
    if isinstance(o, (list, tuple)):
        return [js(v) for v in o]
    if isinstance(o, np.ndarray):
        return js(o.tolist())
    if isinstance(o, (bool, np.bool_)):
        return bool(o)
    if isinstance(o, np.integer):
        return int(o)
    if isinstance(o, np.floating):
        return float(o)
    assert o is None or isinstance(o, (str, int, float)), type(o)
    return o


class Store:
    """data.bin + index.json [{name, dtype, shape, off}] + meta.json {name: value}."""
    KINDS = {"uint8": "u8", "bool": "u8", "int32": "i32", "int64": "i32", "float32": "f32", "float64": "f64"}

    def __init__(self, d: Path):
        shutil.rmtree(d, ignore_errors=True)
        d.mkdir(parents=True)
        self.d, self.f, self.off, self.index, self.meta, self.seen, self.names = d, open(d / "data.bin", "wb"), 0, [], {}, {}, set()

    def _name(self, name):
        assert name not in self.names, f"{name} written twice"
        self.names.add(name)

    def json(self, name, v):
        self._name(name)
        self.meta[name] = js(v)

    def arr(self, name, a, enc=None):
        self._name(name)
        a = np.ascontiguousarray(a)
        shape, kind = list(a.shape), self.KINDS[a.dtype.name]
        if a.dtype == np.int64:
            assert not a.size or np.abs(a).max() < 2 ** 31
            a = a.astype(np.int32)
        if enc == "bits":                       # a 0/1 map, 8 per byte, first pixel in the high bit
            assert a.dtype == np.uint8 and (not a.size or a.max() <= 1)
            a, kind = np.packbits(a.ravel()), "bits"
        elif enc == "ink" and a.size:           # ink = 1 - v / 255 in float32, stored as v
            v = np.rint(255.0 * (1.0 - a.astype(np.float64))).clip(0, 255).astype(np.uint8)
            if np.array_equal((1.0 - v.astype(np.float32) / 255.0).view(np.uint32), a.view(np.uint32)):
                a, kind = v, "ink8"
        b = a.tobytes()
        key = (kind, len(b), hashlib.sha1(b).digest())
        if not b:
            self.seen[key] = 0
        elif key not in self.seen:
            pad = -self.off % 8
            self.f.write(b"\0" * pad + b)
            self.seen[key] = self.off + pad
            self.off += pad + len(b)
        self.index.append({"name": name, "dtype": kind, "shape": shape, "off": self.seen[key]})

    def close(self):
        self.f.close()
        (self.d / "index.json").write_text(json.dumps(self.index))
        (self.d / "meta.json").write_text(json.dumps(self.meta, ensure_ascii=False, allow_nan=False))


# ---------------------------------------------------------------- recorder
NETS = {"orient2_page.onnx": "orientPage", "orient2_line.onnx": "orientLine", "det.onnx": "det", "route_v2_enc.onnx": "routeEnc",
        "route_v2_page.onnx": "routePage", "math1d_v2_enc.onnx": "mathEnc", "math1d_v2_dec_step_kv.onnx": "mathStep", "rel2.onnx": "rel2",
        "linenet_v4.onnx": "linenet", **{f"rec_{g}.onnx": "rec" for g in ("base", "cjk", "rtl", "world", "hw_latin")}}
REG_PICK = [2, 3, 6, 7]                         # image, signature, barcode, qr_code
EOS = 2
COV = ("strip", "dim", "landscape", "rot", "2 votes", "turn undone", "vote zoom", "zoom", "dense", "col rules", "regs", "dropped nt", "vertical", "quads",
       "rec_base", "rec_cjk", "rec_rtl", "rec_world", "mixed chunk", "linenet", "linenet <2 lines", "rec_hw_latin", "hw lines", "fallback 1", "fallback 1 hw", "fallback 2",
       "mathEnc", "math lines", "math cont", "tables")


class Cv:
    """cv2 as upstream's rec.py sees it; keeps the last perspective matrix."""
    M = None

    def __getattr__(self, n):
        return getattr(cv2, n)

    def getPerspectiveTransform(self, *a, **k):
        self.M = cv2.getPerspectiveTransform(*a, **k)
        return self.M


class Recorder:
    def __init__(self):
        import pleias_ocr.det as DET
        import pleias_ocr.engine as ENG
        import pleias_ocr.layout as LAY
        import pleias_ocr.math1d as MA
        import pleias_ocr.rec as REC
        import pleias_ocr.route as ROU
        import pleias_ocr.runtime as RUN

        self.s = None
        self.to_markdown = LAY.to_markdown
        self.lines = {}                         # code object -> {line number: callback(locals)}
        W = self.wrap
        W(RUN.OrtSession, "__call__", self.on_net)
        W(ENG, "normalize_dark_microfilm", self.on_norm)
        W(ENG, "orient_page", self.on_orient)
        W(ENG, "line_flip_vote", self.on_vote, before=lambda *a, **k: self.enter(True))
        W(ENG, "detect_page", self.on_detect, before=self.before_detect)
        W(DET, "detect_vertical_rules", self.on_vrules)
        W(ROU.UnifiedRouterV2, "_prep_v2", self.on_prep)
        W(ROU.UnifiedRouterV2, "route", self.on_route)
        W(REC.LazyLineNet, "detect_and_crop", self.on_linenet)
        W(REC.LazyLineNet, "_decode", lambda out, *a: setattr(self, "ln_lines", js(out)))
        self.cv = REC.cv2 = Cv()
        W(REC, "crop_rec_line", self.on_crop)   # layout.py holds its own reference, so vis_feats does not come here
        W(REC.TextRecognizer, "_hw_read_group", self.on_hw_group)
        W(REC.TextRecognizer, "read_page", self.on_read, before=self.before_read)
        W(MA.Math1DReader, "_decode_batch", None, before=self.before_decode)
        W(MA.Math1DReader, "read_crops", self.on_read_crops)
        W(MA.Math1DReader, "apply", self.on_math, before=self.before_math)
        W(LAY.RelV2Layout, "assemble_page", self.on_layout, before=self.before_layout)
        W(LAY.TF2, "build", self.on_build, before=self.before_build)
        rp, ap, asm = (getattr(o, n).__wrapped__ for o, n in
                       ((REC.TextRecognizer, "read_page"), (MA.Math1DReader, "apply"), (LAY.RelV2Layout, "assemble_page")))
        self.mark(rp, "self.last_hw_posterior = None", self.at_main)
        self.mark(rp, 'if forced_gi is None and bool(cfg.get("rec_empty_fallback"', lambda v: self.snap("out_hw", v, "fb1"))
        self.mark(rp, 'if forced_gi is None and (not strip_mode) and bool(cfg.get("bilingual_recheck"', self.at_fb2)
        self.mark(rp, "return out, embs, n_crop_dropped", self.at_read_end)
        self.mark(ap, "if 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, zp)))) >= thr:", self.at_pregate)
        self.mark(ap, "if 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, acc_z)))) < acc_thr:", self.at_accept)
        self.mark(ap, "n_ml = 0", lambda v: self.math.update(kept=list(v["sel"])))
        self.mark(asm, "bf0 = outs[7][0] if", self.at_feats)
        self.mark(asm, 'if cfg.get("fl_cont", True) and math_reader is not None:', self.at_groups)
        self.mark(asm, "for i, (t, _) in zip(todo, math_reader.read_crops(crops, force=True)):", lambda v: self.cont.append(list(v["todo"])))
        self.mark(asm, "# Assemble elements", self.at_cont_end, after=True)

    # -- plumbing
    def wrap(self, owner, name, on, before=None):
        orig = getattr(owner, name)

        def f(*a, **k):
            if self.s is None:
                return orig(*a, **k)
            if before:
                before(*a, **k)
            out = orig(*a, **k)
            if on:
                on(out, *a, **k)
            return out
        f.__wrapped__ = orig
        setattr(owner, name, f)

    def mark(self, fn, text, cb, after=False):
        src, first = inspect.getsourcelines(fn)
        hits = [first + i for i, l in enumerate(src) if text in l]
        assert len(hits) == 1, (fn.__name__, text, hits)
        self.lines.setdefault(fn.__code__, {})[hits[0] + after] = cb

    def tracer(self, frame, event, arg):
        at = self.lines.get(frame.f_code)
        if at is None:
            return None

        def local(fr, ev, _):
            cb = at.get(fr.f_lineno) if ev == "line" else None
            if cb:
                cb(fr.f_locals)
            return local
        return local

    def page(self, ocr, gray, d: Path):
        self.s = Store(d)
        self.k, self.tape, self.states, self.votes, self.nroute, self.det_calls = 0, [], 0, [], 0, 0
        self.cov = {k: 0 for k in COV}
        self.ran = {k: False for k in ("strip", "orient", "det", "route", "linenet", "route2", "rec", "math", "layout")}
        self.math, self.reads, self.tables, self.cont = None, [], [], []
        self.s.arr("gray", gray)
        sys.settrace(self.tracer)
        try:
            r = ocr.predict_image(gray, page_id=d.name)
        finally:
            sys.settrace(None)
        s, self.s = self.s, None
        doc = r["json"]
        rot = doc["page"].get("rotation", 0) // 90
        s.arr("gray_rot", self.upright)
        if self.votes:
            o = doc["page"]["orient2"]
            v = self.votes[-1] if len(self.votes) > 1 and self.votes[1]["nl"] > self.votes[0]["nl"] else self.votes[0]
            assert v["nl"] == o["lines"]        # the vote the engine went on with: the second one when it undid the turn
            s.json("orient", {"pk": self.pk[0], "pp": self.pk[1], **{k: v[k] for k in ("nl", "mean", "share")}, "flip": o["flip"], "rot_k": rot})
            s.json("votes", self.votes)
            self.ran["orient"] = True
        s.json("tape", self.tape)
        for t in self.tape:
            s.json(f"net{t['k']}", t)
        s.json("tables", self.tables)
        s.json("doc", doc)
        s.json("markdown", r["markdown"])
        s.json("markdown_furniture", self.to_markdown(doc, include_furniture=True))
        c = self.cov
        c["rot"] = rot * 90
        c["tables"] = len(self.tables)
        c["2 votes"] = int(len(self.votes) > 1)
        c["turn undone"] = int(len(self.votes) > 1 and self.votes[1]["nl"] > self.votes[0]["nl"])
        c["landscape"] = int(self.upright.shape[1] > 1.15 * self.upright.shape[0] and bool(self.votes))
        c["dropped nt"] = doc["page"]["audit"].get("route_non_text_dropped", 0)
        for t in self.tape:
            key = t["name"] if t["name"] != "rec" else "rec_" + t["group"]
            if key in c:
                c[key] += t["B"] if t["name"] == "rec" else 1
        self.ran["strip"] = bool(c["strip"])
        s.json("ran", self.ran)
        s.json("coverage", c)
        s.json("info", {"page": d.name, "w": gray.shape[1], "h": gray.shape[0], "kind": PAGES[d.name][0], "source": PAGES[d.name][1],
                        "how": PAGES[d.name][2], "weights": "fp32", "versions": {k: v[0] for k, v in PINS.items()}})
        s.close()
        cv2.imwrite(str(d / "page.png"), gray)

    # -- nets, as PLAN.md section 3 defines them
    def on_net(self, out, sess, *a):
        name = NETS[Path(sess.path).name]
        p, s = f"net{self.k}.", self.s
        t = {"k": self.k, "name": name}

        def W(n, v, enc=None):
            s.arr(p + n, v, enc)
        if name in ("orientPage", "det", "linenet"):
            t |= {"H": a[0].shape[2], "W": a[0].shape[3], "B": 1}
            W("in_x", a[0][0, 0], "ink")
        elif name in ("orientLine", "routeEnc", "rec", "mathEnc"):
            t |= {"H": a[0].shape[2], "W": a[0].shape[3], "B": a[0].shape[0]}
            W("in_x", a[0][:, 0], "ink")
            W("in_w", a[1])
        if name == "orientPage":
            W("out", out[0][0])
        elif name == "orientLine":
            W("out", out[0].reshape(-1))
        elif name == "routeEnc":
            W("out", out[0])
        elif name == "linenet":
            W("out", out[0][0, 0])
        elif name == "det":
            t["regions"], self.pass1 = self.pass1, False    # only a first pass has its regions read
            self.det_calls += 1
            W("seg", out[0][0, 0])
            W("dist", out[1][0, :2])
            if t["regions"]:
                W("reg", out[2][0, REG_PICK])
        elif name == "routePage":
            t["N"] = len(a[0])
            W("in_emb", a[0]); W("in_geo", a[1])
            W("script", out[0]); W("ink", out[1].reshape(-1)); W("math", out[2].reshape(-1)); W("hw_page", out[3].reshape(-1)[:1])
        elif name == "rec":
            t["group"] = Path(sess.path).stem[4:]
            lg, ln, ink, emb = out
            peak = np.empty(lg.shape[:2], np.float32)
            for j, lj in enumerate(lg):                     # ctc_greedy's own arithmetic, on all frames
                mv = lj.max(-1)
                peak[j] = np.exp(mv - (mv + np.log(np.exp(lj - mv[:, None]).sum(-1))))
            t["T"] = lg.shape[1]
            W("ids", lg.argmax(-1)); W("peak", peak); W("len", ln); W("ink", ink)
            if t["group"] == "base":
                W("emb", emb)
        elif name == "mathEnc":
            self.dec |= {"state": self.states, "alive": np.arange(t["B"]), "B": t["B"], "next": None}
            t["state"], self.states = self.states, self.states + 1
        elif name == "mathStep":
            d, step, lg = self.dec, int(a[1][0]), out[0].copy()
            B, al = d["B"], d["alive"]
            assert len(a[0]) == len(al) and (step == 0 or np.array_equal(a[0], d["next"]))
            ban = d["cont"] if step == 0 and not d["force"] else -1
            if ban >= 0:
                lg[:, ban] = -1e9
            ex = np.exp(lg - lg.max(-1, keepdims=True))
            ids, tok = lg.argmax(-1), np.zeros(B, np.int64)
            fi, fp, fa = np.full(B, -1, np.int64), np.zeros(B, np.float32), np.zeros(B, np.uint8)
            tok[al], fi[al], fp[al], fa[al] = a[0], ids, ex.max(-1) / ex.sum(-1), 1
            t |= {"state": d["state"], "step": step, "banId": ban, "B": B, "force": d["force"]}
            W("in_tok", tok); W("alive", fa); W("ids", fi); W("prob", fp)
            nxt = np.full(len(al), d["cont"]) if step == 0 and d["force"] else ids
            d["alive"], d["next"] = al[nxt != EOS], nxt[nxt != EOS]
        elif name == "rel2":
            t["n"] = a[0].shape[1]
            for n, v in zip(("in_f", "in_ge", "in_emb", "in_has"), a):
                W(n, v[0])
            for n, v in zip(("succ", "start", "same", "cell", "cls_logits", "row", "col", "before", "cspan_logits", "rspan_logits"), out):
                W(n, v[0])
            for n, j in (("cls", 4), ("cspan", 8), ("rspan", 9)):
                W(n, out[j][0].argmax(-1))
        self.tape.append(t)
        self.k += 1

    # -- input, orientation, detection
    def on_norm(self, out, img):
        self.s.arr("gray_norm", out)
        self.upright = out
        self.cov["dim"] = int(out is not img)

    def on_orient(self, out, *a, **k):
        self.pk = out

    def enter(self, pass1):
        self.pass1, self.det_calls = pass1, 0

    def on_vote(self, out, ls, ds, img, *a, **k):
        self.votes.append({"nl": out[0], "mean": out[1], "share": out[2], "zoomed": self.det_calls > 1, "size": [img.shape[1], img.shape[0]]})
        self.cov["vote zoom"] |= int(self.det_calls > 1)

    def before_detect(self, sess, img, cfg, det_cache=None):
        self.enter(det_cache is None)
        self.dense, self.cached = False, det_cache is not None

    def on_vrules(self, out, *a, **k):
        self.dense = True
        self.s.arr("vrules", out, "bits")
        self.cov["col rules"] = int(out.any())

    def on_detect(self, out, sess, img, *a, **k):
        boxes, qmap, regs = out
        s, zoomed = self.s, self.det_calls > (0 if self.cached else 1)
        s.arr("boxes", np.array(boxes, np.float64).reshape(-1, 4))
        s.arr("quads", np.array([qmap[tuple(b)] for b in boxes], np.float64).reshape(-1, 4, 2))
        s.json("regs", regs); s.json("zoomed", zoomed); s.json("dense", self.dense)
        self.upright = img
        self.cov |= {"zoom": int(zoomed), "dense": int(self.dense), "regs": len(regs)}
        self.ran["det"] = True

    # -- routing
    def on_prep(self, out, *a, **k):
        self.prep = out

    def on_route(self, out, router, gray, boxes, *a, **k):
        p = "" if self.nroute == 0 else "route2."           # the second call follows LineNet
        self.nroute += 1
        keep, geo, batches = self.prep
        s = self.s
        s.arr(p + "route_boxes", np.array(boxes, np.float64).reshape(-1, 4))
        for n, v in zip(("script", "math", "hand", "doc_hm", "nt"), out):
            s.arr(p + n, v)
        s.arr(p + "geo", np.array(geo, np.float32).reshape(-1, 8))
        s.json(p + "keep", keep)
        s.json(p + "route_batches", [b[0] for b in batches])
        self.ran["route2" if p else "route"] = True

    def on_linenet(self, out, ln, img, *a, **k):
        boxes, poly = out
        s = self.s
        s.json("linenet.lines", self.ln_lines)
        s.json("linenet.used", bool(boxes))
        s.arr("linenet.boxes", np.array(boxes or [], np.float64).reshape(-1, 4))
        s.json("linenet.poly", sorted(poly))
        for i, c in poly.items():
            s.arr(f"linenet.crop{i}", c)
        self.cov["linenet <2 lines"] = int(not boxes)
        self.ran["linenet"] = True

    # -- recognition
    def before_read(self, me, img, boxes, qmap, p_script4, p_hand, **k):
        self.crops, self.hw_calls, self.phase, self.boxes_in = [], [], "main", boxes
        s = self.s
        s.arr("rec.boxes", np.array(boxes, np.float64).reshape(-1, 4))
        s.json("rec.args", {"f64": bool(boxes) and isinstance(boxes[0][3] - boxes[0][1], np.floating), "hw_page": k["hw_page"],
                            "strip_mode": k["strip_mode"], "script": k["script"], "handwriting": k["handwriting"]})
        self.cov["strip"] = int(k["strip_mode"])

    def on_crop(self, out, img, rec, H=64, max_w=8192):
        self.crops.append((rec, None if out is None else self.cv.M, out))

    def snap(self, name, v, phase):
        out = [[i, t, hw, c] for i, (t, hw, c) in v["out"].items()]
        if name != "out_main":
            old = {r[0]: r for r in self.last_out}
            self.cov[{"out_hw": "hw lines", "out_fb1": "fallback 1", "out_fb2": "fallback 2"}[name]] = sum(old.get(r[0]) != r for r in out)
        self.last_out = out
        self.s.json("rec." + name, out)
        self.phase = phase

    def at_main(self, v):
        s, jobs = self.s, []
        for i, b in enumerate(self.boxes_in):               # one job per box, two for a vertical one, in read_page's order
            vert = bool((b[3] - b[1]) > 3.0 * (b[2] - b[0]))
            jobs += [(i, vert)] * (1 + vert)
            self.cov["vertical"] += vert
        assert len(jobs) == len(self.crops)
        meta, pts, M, at = [], np.zeros((len(jobs), 8)), np.zeros((len(jobs), 9)), {}
        for j, ((i, vert), (rec, m, c)) in enumerate(zip(jobs, self.crops)):
            kind = "quad" if "quad" in rec else "box"
            q = np.array(rec[kind], np.float64).reshape(-1)
            pts[j, :len(q)] = q
            meta.append({"i": i, "kind": kind, "vertical": vert, "W": None if c is None else c.shape[1]})
            if c is not None:
                M[j] = m.reshape(-1)
                s.arr(f"rec.crop{j}", c)
                at[id(c)] = j
            self.cov["quads"] += int(kind == "quad" and not vert)
        s.json("rec.jobs", meta)
        s.arr("rec.points", pts)
        s.arr("rec.M", M)
        ch = []
        for c in v["chunks"]:
            wm = max(x.shape[1] for _, x in c)
            ch.append({"jobs": [at[id(x)] for _, x in c], "W": (wm + 3) // 4 * 4, "groups": [v["_group_idx"](i) for i, _ in c]})
        s.json("rec.chunks", ch)
        s.json("rec.cmap", [[i, at[id(c)]] for i, c in v["c_map"].items()])
        self.cov["mixed chunk"] = sum(len(set(c["groups"])) > 1 for c in ch)
        self.snap("out_main", v, "hw")

    def at_fb2(self, v):
        self.s.json("rec.fallback1", {"hw": v.get("fb_hw") or [], "printed": v.get("fb_pr") or []})
        self.cov["fallback 1 hw"] = len(v.get("fb_hw") or [])
        self.snap("out_fb1", v, "fb2")

    def at_read_end(self, v):
        s = self.s
        s.json("rec.fallback2", [g for _, g in v.get("active_non_latin") or []])
        self.snap("out_fb2", v, "end")
        e = [(i, x) for i, x in v["embs"].items() if x is not None]
        s.json("rec.emb_i", [i for i, _ in e])
        s.arr("rec.emb", np.array([x for _, x in e], np.float32).reshape(-1, 192))

    def on_hw_group(self, out, me, group, crops):
        n = len(self.hw_calls)
        self.hw_calls.append({"phase": self.phase, "group": group, "n": len(crops), "out": [list(r) for r in out[0]]})
        for j, c in enumerate(crops):
            self.s.arr(f"rec.hw{n}.crop{j}", c)

    def on_read(self, out, *a, **k):
        self.s.json("rec.hw_calls", self.hw_calls)
        self.s.json("rec.dropped", out[2])
        self.ran["rec"] = True

    # -- math
    def put_lines(self, name, lines):
        self.s.json(name, [{k: v for k, v in l.items() if k != "rec_emb"} for l in lines])

    def before_decode(self, me, crops, force=False):
        self.dec = {"force": bool(force), "cont": me.voc.stoi.get("\\cont", -1)}

    def on_read_crops(self, out, me, crops, force=False, bs=64):
        n = len(self.reads)
        self.reads.append({"force": bool(force), "n": len(crops), "out": [list(r) for r in out]})
        self.s.json(f"math.read{n}", self.reads[-1])
        for j, c in enumerate(crops):
            self.s.arr(f"math.read{n}.crop{j}", c)

    def before_math(self, me, img, lines):
        self.put_lines("math.lines_before", lines)
        em = [l.get("rec_emb") for l in lines]
        self.s.arr("lines.emb", np.array([np.zeros(192, np.float32) if e is None else e for e in em], np.float32).reshape(-1, 192))
        self.s.arr("lines.has_emb", np.array([e is not None for e in em], np.uint8))
        self.math = {"sel": [k for k, l in enumerate(lines) if l.get("r5") == 4 and not l["hw"]], "kept": [], "pre": [], "acc": []}

    def at_pregate(self, v):
        self.math["pre"].append((v["i"], list(v["ff"]), v["zp"]))

    def at_accept(self, v):
        self.math["acc"].append((v["i"], v["t"], v["fl_c"], list(v["f_"]), v["acc_z"]))

    def on_math(self, out, me, img, lines):
        s, m = self.s, self.math
        assert [p[0] for p in m["pre"]] == m["sel"]
        s.json("math.sel", m["sel"]); s.json("math.kept", m["kept"])
        s.arr("math.pre_feats", np.array([p[1] for p in m["pre"]], np.float64).reshape(-1, 21))
        s.arr("math.pre_z", np.array([p[2] for p in m["pre"]], np.float64))
        s.json("math.accept", [{"i": i, "text": t, "conf": c, "z": z, "accepted": lines[i].get("src") == "fl"} for i, t, c, _, z in m["acc"]])
        s.arr("math.feats", np.array([p[3] for p in m["acc"]], np.float64).reshape(-1, 21))
        s.json("math.n", out)
        self.put_lines("math.lines_after", lines)
        self.ran["math"] = True
        self.cov["math lines"] = out

    # -- layout
    def before_layout(self, me, img, lines, regs, math_reader=None, hw_page=False):
        self.s.json("layout.args", {"hw_page": hw_page, "f64": bool(lines) and isinstance(lines[0]["bbox"][3] - lines[0]["bbox"][1], np.floating)})

    def at_feats(self, v):
        s = self.s
        s.json("layout.sort", v["S_"])
        s.arr("layout.f", v["f_arr"][0]); s.arr("layout.ge", v["ge"][0])
        s.arr("layout.hr", v["rmaps"][0], "bits"); s.arr("layout.vr", v["rmaps"][1], "bits")
        self.ran["layout"] = True

    def at_groups(self, v):
        s = self.s
        s.json("layout.order", v["order"]); s.json("layout.grp", v["grp"]); s.json("layout.cellg", v["cellg"]); s.json("layout.cls", v["cls_l"])

    def at_cont_end(self, v):
        hops = [h for j, h in enumerate(self.cont) if j == 0 or h != self.cont[j - 1]]      # the traced loop line fires once per row
        self.s.json("layout.cont", hops)
        self.put_lines("layout.lines", v["lines"])
        self.cov["math cont"] = sum(map(len, hops))

    def before_build(self, lines, idx, rowg, colg, cellg, is_head, hr_map=None, cspan_pred=None, rspan_pred=None):
        self.targs = {"lines": js(lines), "idx": js(idx), "rowg": js(rowg), "colg": js(colg), "cellg": js(cellg),
                      "head": [i for i in idx if is_head(i)], "hr": "layout.hr" if hr_map is not None else None,
                      "cspan": js(cspan_pred), "rspan": js(rspan_pred)}

    def on_build(self, out, *a, **k):
        self.tables.append({"args": self.targs, "result": js(out)})

    def on_layout(self, out, *a, **k):
        self.s.json("layout.doc", copy.deepcopy(out[0]))    # before the engine adds its audit and turns the boxes back


# ---------------------------------------------------------------- runs
_OCR = _REC = None


def _init(onnx, record):
    global _OCR, _REC
    cv2.setNumThreads(1)
    sys.path.insert(0, ".")
    from pleias_ocr import PleiasOCR

    _REC = Recorder() if record else None
    _OCR = PleiasOCR(onnx, threads=1, device="cpu", no_arena=True)


def _run(job):
    src, dst = map(Path, job)
    g = cv2.imread(str(src), cv2.IMREAD_GRAYSCALE)
    t = time.time()
    if _REC:
        _REC.page(_OCR, g, dst)
    else:
        r = _OCR.predict_image(g, page_id=src.stem)
        dst.write_text(json.dumps({"markdown": r["markdown"], "doc": js(r["json"])}, ensure_ascii=False))
    return src.stem, time.time() - t


def run(a, record):
    from concurrent.futures import ProcessPoolExecutor, as_completed
    from multiprocessing import get_context

    out = a.work / ("fx" if record else f"plain-{a.tag}")
    out.mkdir(exist_ok=True)
    names = a.only.split(",") if a.only else list(PAGES)
    jobs = [(str(a.work / "in" / f"{n}.png"), str(out / n if record else out / f"{n}.json")) for n in names]
    with ProcessPoolExecutor(a.workers, get_context("spawn"), _init, (str(a.onnx), record), max_tasks_per_child=12) as pool:
        for f in as_completed([pool.submit(_run, j) for j in jobs]):
            print("%s %.1f s" % f.result(), flush=True)


def changed(a, b):
    s = difflib.SequenceMatcher(None, a, b, autojunk=False)
    return sum(max(i2 - i1, j2 - j1) for t, i1, i2, j1, j2 in s.get_opcodes() if t != "equal")


def finish(a):
    bad, cov, rows = 0, {}, []
    for n in PAGES:
        f = a.work / "fx" / n / "meta.json"
        m = json.loads(f.read_text())
        plain = {t: json.loads((a.work / f"plain-{t}" / f"{n}.json").read_text()) for t in ("fp32", "fp16", "int8")}
        same = [m[k] == plain["fp32"][k] for k in ("markdown", "doc")]
        bad += not all(same)
        for t in ("fp16", "int8"):
            m[f"markdown_{t}"], m[f"doc_{t}"] = plain[t]["markdown"], plain[t]["doc"]
        d = [changed(m["markdown"], m[f"markdown_{t}"]) for t in ("fp16", "int8")]
        rows.append((n, len(m["markdown"]), "yes" if all(same) else f"NO {same}", d[0], d[1]))
        cov[n] = m["coverage"]
        f.write_text(json.dumps(m, ensure_ascii=False, allow_nan=False))
    (a.work / "fx" / "pages.json").write_text(json.dumps(list(PAGES)))
    w = max(map(len, PAGES))
    let = [chr(65 + i) if i < 26 else chr(71 + i) for i in range(len(COV))]
    print("coverage (a count, or the angle for rot; . = path not taken)")
    print("\n".join(f"  {x} = {k}" for x, k in zip(let, COV)))
    print(" " * w + "".join(f"{x:>5s}" for x in let))
    for n, c in cov.items():
        print(f"{n:{w}s}" + "".join(f"{c[k] or '.':>5}" for k in COV))
    print("\npaths no page reaches:", [k for k in COV if not any(c[k] for c in cov.values())] or "none")
    print("rotations reached:", sorted({c["rot"] for c in cov.values()}))
    print(f"\n{'page':{w}s} chars  recorded = plain  fp16 changed  int8 changed")
    for r in rows:
        print(f"{r[0]:{w}s} {r[1]:5d}  {r[2]:>16s}  {r[3]:12d}  {r[4]:12d}")
    print("total", sum(r[1] for r in rows), "fp16", sum(r[3] for r in rows), "int8", sum(r[4] for r in rows))
    sys.exit(bool(bad))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=("pages", "plain", "record", "finish"))
    ap.add_argument("--work", type=Path, required=True)
    ap.add_argument("--ds", type=Path)
    ap.add_argument("--onnx", type=Path, default=Path("onnx"))
    ap.add_argument("--tag", default="fp32")
    ap.add_argument("--only", default="")
    ap.add_argument("--workers", type=int, default=2)
    a = ap.parse_args()
    {"pages": make_pages, "plain": lambda a: run(a, False), "record": lambda a: run(a, True), "finish": finish}[a.cmd](a)
