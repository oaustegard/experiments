#!/usr/bin/env python3
"""Golden archives for ilogs-web step 2 (DESIGN-2.md 6.1, unit U0). Runs INSIDE the jail only (it imports the ilogs source):

    python3 ref/dump_archive.py --out golden_arch [--only G1,G2,G3,G4,G5,G6,G7] [--threads 4]

G1 the CPU self-test archive (pinned); G2 a feature text on the API path; G3 the six self-test variants of the 20 KB text;
G4 G1's text with invalid UTF-8 (mode-4 frame); G5 G2's text in the version-2 layout (fmt 0, no size tier: segment 16384); G6 JSON lines (hoist);
G7 G2's text with the n-gram mixture forced on (version-7 wrapper);
G8 about 128 KB of server log lines through api.compress, the CLI's own path, for timing decoders on a real GPU: only
file.ilog, input.bin and a short meta.json, written to --bench-out (the reference does not decode it here: ours checks
the bytes against the input).

For each archive it builds the coder the way api._mac_coder does on device "cpu" (without the load-time self-test),
compresses the text with gb_archive.compress_archive, decompresses it again, and records what both sides computed:

  <G>/text.txt            the input (UTF-8; G4's is the PUA text, input.bin the raw bytes)
  <G>/archive.gb          the GB archive bytes (what compress_archive returns)
  <G>/file.ilog           a whole .ilog file: api._header + one model frame (api._frame) around the API payload
  <G>/meta.json           options, sha256 of the archive (and the pin it must equal), header fields from the compact
                          reader, vocabulary / pairs / marker settings, the strings after each decode stage
  <G>/zip_*.npy           zip side: per coded segment its events (zip_ev, zip_off), the plain bounds (zip_plo, zip_phi),
                          and with the n-gram mixture the mixed bounds (zip_mlo, zip_mhi) and the drafts (zip_d, zip_L)
  <G>/dec_*.npy           decode side: events per body (dec_ev, dec_off), the expanded token ids G (dec_tokens),
                          present (dec_present, uint8)

Pins (api.py CPU_SELFTEST / SELFTEST): G1's archive sha256 starts with 7ef761c30374342d.
"""
import argparse
import hashlib
import json
import os
import sys
import time

import numpy as np

PIN = {"G1": "7ef761c30374342d"}


def log(s):
    print(f"[{time.strftime('%H:%M:%S')}] {s}", flush=True)


def feature_text():
    """About 10 KB written to exercise every decoder stage: hoisted JSON strings, timestamps, UUID and hex runs, tool ids,
    numbered listing lines (lnum2), float columns (ncol), base64 (b64), repeated blocks (copies, markers), CJK and emoji."""
    x = 987654321

    def rnd():
        nonlocal x
        x = (x * 6364136223846793005 + 1442695040888963407) % 2**64
        return x >> 33
    out = []
    for i in range(20):
        u = f"{rnd():08x}-{rnd() & 0xFFFF:04x}-{rnd() & 0xFFFF:04x}-{rnd() & 0xFFFF:04x}-{rnd() * 4096 + (rnd() & 4095):012x}"
        out.append(json.dumps({"ts": f"2026-12-14T{i % 24:02d}:{rnd() % 60:02d}:{rnd() % 60:02d}.{rnd() % 1000000:06d}Z",
                               "id": f"toolu_{rnd():08x}{rnd():08x}", "req": u, "sha": f"{rnd():016x}{rnd():016x}",
                               "msg": "the quick brown fox jumps over the lazy dog " * (1 + i % 4) + f"#{i}",
                               "n": rnd() % 100000}) + "\n")
    for i in range(1, 41):
        out.append(f"{i:>6}\t    def handler_{i}(self, req): return self.route(req, {rnd() % 997})\n")
    for i in range(100):
        a, b, c = (rnd() / 2**31 * 1000, rnd() / 2**31 - 0.5, rnd() / 2**31 * 1e-3)
        out.append(f"{1000 + i:5d} {a:.14f} {b:.15f} {c:.17g}\n")
    blob = bytes(rnd() & 255 for _ in range(4500))
    import base64
    b64 = base64.b64encode(blob).decode()
    out += [b64[j:j + 76] + "\n" for j in range(0, len(b64), 76)]
    block = "".join(out[20:30])
    out.append(block)
    out.append("日志压缩测试 café 🚀🧪 naïve résumé ありがとう 한국어 ✓\n" * 3)
    out.append(block)
    return "".join(out)


def jsonl_text():
    """About 20 KB of JSON lines whose long string values (with escapes, tabs, quotes, CJK and emoji) hoist moves out."""
    x = 424242

    def rnd():
        nonlocal x
        x = (x * 6364136223846793005 + 1442695040888963407) % 2**64
        return x >> 33
    words = ["error", "warn", "info", "request", "user", "session", "token", "retry", "timeout", "cache", "disk", "agent", "tool", "call", "result"]
    out = []
    for i in range(60):
        msg = " ".join(words[rnd() % len(words)] for _ in range(12 + rnd() % 20))
        detail = f'step {i}\nline "two" with a tab\tand a backslash \\ and ü ñ 中文 🚀 then {msg}'
        out.append(json.dumps({"ts": f"2026-12-15T{i % 24:02d}:{rnd() % 60:02d}:{rnd() % 60:02d}Z", "level": words[rnd() % 3],
                               "id": f"toolu_{rnd():08x}{rnd():08x}", "msg": msg + ".", "detail": detail, "n": rnd() % 1000},
                              ensure_ascii=False) + "\n")
    return "".join(out)


def server_log_text(n=131072):
    """About n bytes of web-server and worker log lines: timestamps, levels, client addresses, request ids, paths, status
    codes, latencies, user agents, and now and then a multi-line stack trace."""
    x = 271828

    def rnd():
        nonlocal x
        x = (x * 6364136223846793005 + 1442695040888963407) % 2**64
        return x >> 33
    paths = ["/api/v1/users", "/api/v1/orders", "/api/v1/orders/{id}", "/static/app.js", "/static/app.css", "/health",
             "/api/v1/search?q={q}", "/login", "/logout", "/api/v2/items/{id}/reviews", "/metrics"]
    agents = ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
              "curl/8.5.0", "python-requests/2.32.3", "Go-http-client/2.0"]
    words = ["cache", "miss", "hit", "user", "order", "payment", "retry", "queue", "worker", "shard", "replica", "lease", "token"]
    st = ['Traceback (most recent call last):', '  File "/srv/app/handlers/orders.py", line 214, in post',
          '    order = self.repo.create(user, items)', '  File "/srv/app/repo.py", line 88, in create',
          '    raise ConflictError(f"order {oid} exists")', 'repo.ConflictError: order {oid} exists']
    out, size, t = [], 0, 1765843200
    while size < n:
        t += rnd() % 4
        ts = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(t)) + f".{rnd() % 1000:03d}Z"
        r = rnd() % 100
        if r < 70:
            pth = paths[rnd() % len(paths)].replace("{id}", str(rnd() % 50000)).replace("{q}", words[rnd() % len(words)])
            code = [200, 200, 200, 200, 201, 204, 301, 304, 400, 401, 404, 409, 500, 503][rnd() % 14]
            line = (f'{ts} INFO http {rnd() % 223 + 1}.{rnd() % 256}.{rnd() % 256}.{rnd() % 256} "{["GET", "GET", "POST", "PUT", "DELETE"][rnd() % 5]} '
                    f'{pth} HTTP/1.1" {code} {rnd() % 40000} {rnd() % 900 + 1}ms req={rnd():08x}{rnd() & 0xFFFF:04x} "{agents[rnd() % len(agents)]}"')
        elif r < 92:
            lvl = ["DEBUG", "INFO", "WARN"][rnd() % 3]
            line = (f"{ts} {lvl} worker-{rnd() % 16} job={rnd() % 1000000} " + " ".join(words[rnd() % len(words)] for _ in range(3 + rnd() % 6))
                    + f" took={rnd() % 5000 / 1000:.3f}s queue_depth={rnd() % 200}")
        elif r < 98:
            line = f"{ts} ERROR db pool exhausted: {rnd() % 64}/64 connections busy, waited {rnd() % 30000}ms (shard {rnd() % 8})"
        else:
            oid = f"{rnd():08x}"
            line = f"{ts} ERROR unhandled exception in POST /api/v1/orders\n" + "\n".join(s.replace("{oid}", oid) for s in st)
        out.append(line + "\n")
        size += len(out[-1])
    return "".join(out)


def bench_dump(G, text, args, api, name, coder, opts):
    """file.ilog through api.compress (the CLI's path), input.bin and meta.json. The API gets the coder already built here
    (api._coder would build a second one and run the self-test, which does not fit in this container's memory)."""
    api._cur = (name, coder, opts, os.getpid())
    d = os.path.join(args.bench_out, G)
    os.makedirs(d, exist_ok=True)
    data = text.encode("utf-8")
    t0 = time.time()
    blob = api.compress(data)
    tz = time.time() - t0
    with open(os.path.join(d, "file.ilog"), "wb") as f:
        f.write(blob)
    with open(os.path.join(d, "input.bin"), "wb") as f:
        f.write(data)
    meta = {"id": G, "bytes": len(data), "ilog_bytes": len(blob), "lines": text.count("\n"), "zip_s": round(tz, 1),
            "sha256": hashlib.sha256(blob).hexdigest()}
    with open(os.path.join(d, "meta.json"), "w") as f:
        json.dump(meta, f, indent=1)
    log(f"{G}: {len(data)} B -> {len(blob)} B file, sha256 {meta['sha256'][:16]}; zip {tz:.0f} s")


def to_json(v):
    if isinstance(v, (bytes, bytearray)):
        return {"hex": bytes(v).hex()}
    if isinstance(v, np.ndarray):
        return v.tolist() if v.size <= 4096 else {"ndarray": list(v.shape), "dtype": str(v.dtype)}
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, dict):
        return {str(k): to_json(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [to_json(x) for x in v] if len(v) <= 4096 else {"len": len(v)}
    if isinstance(v, (int, float, str, bool)) or v is None:
        return v
    return repr(v)[:200]


def cat(arrs, dtype):
    arrs = [np.asarray(a, dtype=dtype).ravel() for a in arrs]
    off = np.concatenate([[0], np.cumsum([len(a) for a in arrs])]).astype(np.int64)
    return (np.concatenate(arrs) if arrs else np.zeros(0, dtype)), off


def build_coder():
    from ilogs import api
    from ilogs.archive import pairs as P
    from ilogs.mac.coder import MacCoder
    name = api.DEFAULT_CODER
    model, imodel, pairs_dir = api._paths(name)
    if pairs_dir is not None:
        P.PAIRS_DIR = str(pairs_dir)
    v = api._versions()[name]
    coder = MacCoder(str(model), **dict(v["coder"], int_model=str(imodel), device="cpu"))
    return api, name, coder, dict(v.get("archive", {}))


def variant0(api, opts):
    """_selftest_hashes(only=0): the smallest size tier forced, no API-only options"""
    base = {k: v for k, v in opts.items() if k != "size_tiers" and k not in api.API_OPTS}
    t = min(opts["size_tiers"], key=lambda x: x[0])[1]
    return dict(base, size_tiers=[(1 << 62, t)])


def api_path(api, opts):
    return {k: v for k, v in opts.items() if k not in api.API_OPTS}


class Recorder:
    """monkeypatches around the zip and unzip passes; every patch is undone by close()"""

    def __init__(self, coder):
        from ilogs.archive import compact, fields, gb, hoist, pairs
        from ilogs.engine import ngram_mix as NM
        self.coder, self.undo = coder, []
        self.zip, self.mixed, self.rows, self.dec, self.stages = [], [], [], {}, {}

        def patch(obj, attr, make):
            old = getattr(obj, attr)
            setattr(obj, attr, make(old))
            self.undo.append((obj, attr, old))

        def zb(old):
            def f(segs, sink=None):
                r = old(segs, sink)
                if sink is None:
                    self.zip.append(([np.asarray(s, np.int64) for s in segs], [(np.asarray(lo), np.asarray(hi)) for lo, hi in r]))
                return r
            return f

        def mx(old):
            def f(e, segs, lohi):
                r = old(e, segs, lohi)
                self.mixed.append(([np.asarray(s, np.int64) for s in segs], [(np.asarray(lo), np.asarray(hi)) for lo, hi in lohi],
                                   [(np.asarray(lo), np.asarray(hi)) for lo, hi in r]))
                return r
            return f

        def zr(old):
            def f(*a, **k):
                r = old(*a, **k)
                self.rows.append((np.asarray(r[0]).copy(), np.asarray(r[1]).copy()))
                return r
            return f

        def rd(old):
            def f(*a, **k):
                C = old(*a, **k)
                self.dec["compact"] = {k_: to_json(v) for k_, v in C.items() if k_ != "bodies"}
                self.dec["bodies"] = to_json(C.get("bodies"))
                return C
            return f

        def sm(old):
            def f(c, present, *a, **k):
                if present is not None:
                    self.dec["present"] = np.asarray(present).astype(np.uint8)
                return old(c, present, *a, **k)
            return f

        def mk(old):
            def f(*a, **k):
                r = old(*a, **k)
                self.dec["mk"] = to_json(r)
                return r
            return f

        def dtm(old):
            def f(bodies, *a, **k):
                r = old(bodies, *a, **k)
                self.dec["events"] = [np.asarray(x, np.int64) for x in r]
                return r
            return f

        def ex(old):
            def f(R, copies, total):
                G = old(R, copies, total)
                self.dec["tokens"] = np.asarray(G, np.int64)
                return G
            return f

        def stage(key):
            def wrap(old):
                def f(*a, **k):
                    r = old(*a, **k)
                    self.stages.setdefault(key, []).append(r if isinstance(r, str) else list(r))
                    return r
                return f
            return wrap

        patch(coder, "_zip_bounds", zb)
        patch(coder, "_mixed", mx)
        patch(NM, "zip_rows", zr)
        patch(compact, "read", rd)
        patch(gb, "_set_mask", sm)
        patch(pairs, "unzip_mk", mk)
        patch(coder, "decompress_tokens_many", dtm)
        patch(gb, "expand", ex)
        patch(gb.fast_detok, "decode_many", stage("detok"))
        patch(fields, "restore", stage("fields_restored"))
        patch(hoist, "unhoist", stage("unhoisted"))
        from ilogs.archive import unzip_stream
        patch(unzip_stream, "ON", lambda old: False)  # the in-process path, whose stages the patches above see

    def close(self):
        for obj, attr, old in reversed(self.undo):
            setattr(obj, attr, old)


def dump(G, text, opts, args, api, name, coder, raw=None, mode=0):
    from ilogs.archive import gb as gb_archive
    d = os.path.join(args.out, G)
    os.makedirs(d, exist_ok=True)
    rec = Recorder(coder)
    try:
        t0 = time.time()
        blob = gb_archive.compress_archive(coder, [text], **opts)
        tz = time.time() - t0
        n_zip = len(rec.zip)
        (back,) = gb_archive.decompress_archive(coder, blob)
        tu = time.time() - t0 - tz
    finally:
        rec.close()
    assert back == text, f"{G}: round trip differs"
    sha = hashlib.sha256(blob).hexdigest()
    if G in PIN:
        assert sha[:16] == PIN[G], f"{G}: archive sha256 {sha[:16]} != pinned {PIN[G]} (the jail does not reproduce upstream)"
    data = raw if raw is not None else text.encode("utf-8")
    w, t = api._ids(name)
    env = api._env_text().encode("ascii", "replace")
    payload = w + t + api._varint(len(env)) + env + api._varint(0) + blob
    head, pl = api._frame(data, mode, payload)
    with open(os.path.join(d, "archive.gb"), "wb") as f:
        f.write(blob)
    with open(os.path.join(d, "file.ilog"), "wb") as f:
        f.write(api._header(name) + head + pl)
    with open(os.path.join(d, "text.txt"), "w", encoding="utf-8", newline="") as f:
        f.write(text)
    if raw is not None:
        with open(os.path.join(d, "input.bin"), "wb") as f:
            f.write(raw)
    arrays = {}
    segs = [s for segs_, _ in rec.zip[:n_zip] for s in segs_]
    plain = [b for _, lohi in rec.zip[:n_zip] for b in lohi]
    if rec.mixed:  # the probe path: the plain bounds came in to _mixed, the mixed ones out
        segs = [s for s_, _, _ in rec.mixed for s in s_]
        plain = [b for _, p, _ in rec.mixed for b in p]
        mixed = [b for _, _, m in rec.mixed for b in m]
        arrays["zip_mlo"], _ = cat([lo for lo, _ in mixed], np.int64)
        arrays["zip_mhi"], _ = cat([hi for _, hi in mixed], np.int64)
        arrays["zip_d"], _ = cat([dr for dr, _ in rec.rows], np.int64)
        arrays["zip_L"], _ = cat([ll for _, ll in rec.rows], np.int64)
    arrays["zip_ev"], arrays["zip_off"] = cat(segs, np.int64)
    arrays["zip_plo"], _ = cat([lo for lo, _ in plain], np.int64)
    arrays["zip_phi"], _ = cat([hi for _, hi in plain], np.int64)
    if "events" in rec.dec:
        arrays["dec_ev"], arrays["dec_off"] = cat(rec.dec["events"], np.int64)
    if "tokens" in rec.dec:
        arrays["dec_tokens"] = rec.dec["tokens"]
    if "present" in rec.dec:
        arrays["dec_present"] = rec.dec["present"]
    for k, a in arrays.items():
        np.save(os.path.join(d, k + ".npy"), a)
    inner = blob[:4] + blob[6:] if blob[4] == 7 else blob   # under the version-7 wrapper (varint table id 1)
    meta = {"id": G, "coder": name, "mode": mode, "chars": len(text), "bytes": len(data), "archive_bytes": len(blob),
            "ilog_bytes": len(api._header(name)) + len(head) + len(pl), "sha256": sha, "pin": PIN.get(G),
            "options": to_json(opts), "zip_s": round(tz, 1), "unzip_s": round(tu, 1), "version_bytes": list(blob[4:6]),
            "fingerprint": inner[5:13].hex(), "weights_sha8": w.hex(), "tokenizer_sha8": t.hex(), "n_zip_calls": n_zip,
            "n_mixed_calls": len(rec.mixed), "nmix_kept": bool(rec.mixed) and blob[4] == 7,
            "compact": rec.dec.get("compact"), "bodies": rec.dec.get("bodies"), "mk": rec.dec.get("mk"),
            "stages": dict(rec.stages.items()), "arrays": {k: [list(a.shape), str(a.dtype)] for k, a in arrays.items()}}
    with open(os.path.join(d, "meta.json"), "w") as f:
        json.dump(meta, f, indent=1, ensure_ascii=False)
    log(f"{G}: {len(data)} B -> {len(blob)} B archive, sha256 {sha[:16]}{' (pinned)' if G in PIN else ''}; zip {tz:.0f} s, unzip {tu:.0f} s")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="golden_arch")
    ap.add_argument("--only", default="G1,G2")
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--bench-out", default="golden_bench")
    args = ap.parse_args()
    if args.threads:
        import torch
        torch.set_num_threads(args.threads)
    api, name, coder, opts = build_coder()
    log(f"coder {name} on cpu; archive options {sorted(opts)}")
    want = args.only.split(",")
    st = api._selftest_text()
    if "G1" in want:
        dump("G1", st[:api.CPU_SELFTEST_CHARS], variant0(api, opts), args, api, name, coder)
    if "G2" in want:
        dump("G2", feature_text(), api_path(api, opts), args, api, name, coder)
    if "G4" in want:
        raw = bytearray(st[:api.CPU_SELFTEST_CHARS].encode("utf-8"))
        for i in range(0, len(raw), 33):
            raw[i] = 0x80 | (raw[i] & 0x7F)
        text, nbad = api._pua(bytes(raw))
        log(f"G4: {nbad} non-UTF-8 bytes")
        dump("G4", text, variant0(api, opts), args, api, name, coder, raw=bytes(raw), mode=api.MODEL_PUA)
    if "G5" in want:
        # without size tiers: a tier whose segment differs from the coder's forces fmt=1 (gb.py:347-352)
        dump("G5", feature_text(), dict(api_path(api, opts), fmt=0, size_tiers=None), args, api, name, coder)
    if "G6" in want:
        dump("G6", jsonl_text(), api_path(api, opts), args, api, name, coder)
    if "G7" in want:
        dump("G7", feature_text(), dict(api_path(api, opts), nmix_probe=False), args, api, name, coder)
    if "G8" in want:
        bench_dump("G8", server_log_text(), args, api, name, coder, opts)
    if "G3" in want:
        for i, o in enumerate(api_variants(api, opts)):
            dump(f"G3_{i}", st, o, args, api, name, coder)
    sys.exit(0)


def api_variants(api, opts):
    """_selftest_hashes' archive paths: each size tier forced, the default path, then all again with the mixture forced on"""
    base = {k: v for k, v in opts.items() if k != "size_tiers" and k not in api.API_OPTS}
    vs = [dict(base, size_tiers=[(1 << 62, t)]) for _, t in sorted(opts.get("size_tiers") or [], key=lambda x: x[0])]
    vs.append(base)
    if base.get("nmix_probe"):
        vs += [dict(o, nmix_probe=False) for o in list(vs)]
    return vs


if __name__ == "__main__":
    main()
