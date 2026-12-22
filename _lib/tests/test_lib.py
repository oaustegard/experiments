"""Tests for the shared helpers in `_lib/`.

Run: python3 -m pytest _lib/tests/ -q     (or: python3 _lib/tests/test_lib.py)

These cover the pieces that several experiments depend on, so a change
here that breaks them is caught before it breaks a pipeline that takes
hours to fail.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from _lib.pipeline import chunked, load_json, retry, save_json  # noqa: E402
from _lib.paths import EXPERIMENTS_ROOT, experiment, spoke, spokes_root  # noqa: E402
from _lib.textnorm import ascii_fold  # noqa: E402


# --------------------------------------------------------------------- retry

def test_retry_returns_first_success():
    calls = []
    assert retry(lambda: (calls.append(1), "ok")[1], sleep=lambda _: None) == "ok"
    assert len(calls) == 1, "should not retry a call that succeeded"


def test_retry_succeeds_after_transient_failures():
    state = {"n": 0}

    def flaky():
        state["n"] += 1
        if state["n"] < 3:
            raise ValueError("transient")
        return "ok"

    assert retry(flaky, sleep=lambda _: None, log=lambda _: None) == "ok"
    assert state["n"] == 3


def test_retry_reraises_last_exception():
    def always():
        raise ValueError("boom")

    try:
        retry(always, attempts=3, sleep=lambda _: None, log=lambda _: None)
    except ValueError as e:
        assert str(e) == "boom", "must surface the real error, not a wrapper"
    else:
        raise AssertionError("expected ValueError")


def test_retry_does_not_sleep_after_final_attempt():
    """The original slept after the last failure too — up to `cap` seconds of
    dead time before raising. Deliberate fix; pinned so it stays fixed."""
    waits = []

    def always():
        raise ValueError("boom")

    try:
        retry(always, attempts=4, sleep=waits.append, log=lambda _: None)
    except ValueError:
        pass
    assert len(waits) == 3, f"4 attempts should sleep 3 times, slept {len(waits)}"


def test_retry_backoff_is_capped_and_jittered():
    waits = []

    def always():
        raise ValueError("boom")

    try:
        retry(always, attempts=8, base=2.0, cap=5.0, sleep=waits.append, log=lambda _: None)
    except ValueError:
        pass
    assert all(w <= 5.5 for w in waits), f"cap+jitter exceeded: {waits}"
    assert waits[0] < waits[-1], "backoff should grow"


def test_retry_only_catches_listed_exceptions():
    def wrong_type():
        raise KeyError("not retryable")

    try:
        retry(wrong_type, retry_on=(ValueError,), sleep=lambda _: None, log=lambda _: None)
    except KeyError:
        pass
    else:
        raise AssertionError("should not have caught KeyError")


def test_retry_rejects_zero_attempts():
    try:
        retry(lambda: "x", attempts=0)
    except ValueError:
        pass
    else:
        raise AssertionError("expected ValueError for attempts=0")


# ------------------------------------------------------------------- chunked

def test_chunked_splits_and_keeps_short_tail():
    assert list(chunked(range(7), 3)) == [[0, 1, 2], [3, 4, 5], [6]]


def test_chunked_exact_multiple_has_no_empty_tail():
    assert list(chunked(range(6), 3)) == [[0, 1, 2], [3, 4, 5]]


def test_chunked_empty_yields_nothing():
    assert list(chunked([], 3)) == []


def test_chunked_consumes_lazily():
    def gen():
        yield from range(5)

    assert list(chunked(gen(), 2)) == [[0, 1], [2, 3], [4]]


def test_chunked_rejects_zero_size():
    try:
        list(chunked([1], 0))
    except ValueError:
        pass
    else:
        raise AssertionError("expected ValueError for n=0")


# ---------------------------------------------------------------- checkpoint

def test_save_and_load_roundtrip():
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "x.json"
        save_json(p, {"a": [1, 2]})
        assert load_json(p) == {"a": [1, 2]}


def test_load_json_missing_returns_default():
    with tempfile.TemporaryDirectory() as d:
        assert load_json(Path(d) / "nope.json", default={"fallback": True}) == {"fallback": True}


def test_save_json_creates_parents():
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "deep" / "nested" / "x.json"
        save_json(p, [1])
        assert p.exists()


def test_save_json_leaves_no_tmp_file():
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "x.json"
        save_json(p, {"a": 1})
        assert list(Path(d).iterdir()) == [p], "atomic write should not leave a .tmp behind"


def test_save_json_overwrite_is_atomic_in_effect():
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "x.json"
        save_json(p, {"v": 1})
        save_json(p, {"v": 2})
        assert json.loads(p.read_text()) == {"v": 2}


def test_save_json_serialises_non_json_types():
    """default=str keeps a checkpoint from dying on a stray Path or datetime."""
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "x.json"
        save_json(p, {"p": Path("/tmp/z")})
        assert load_json(p) == {"p": "/tmp/z"}


# ------------------------------------------------------------------ textnorm

def test_ascii_fold_folds_stroked_letters_nfkd_would_drop():
    # The bug this module exists for: plain NFKD drops the l-stroke.
    assert ascii_fold("Odrzywołek") == "odrzywolek"


def test_ascii_fold_covers_the_stroked_set():
    assert ascii_fold("Øst") == "ost"
    assert ascii_fold("Þór") == "thor"
    assert ascii_fold("Straße") == "strasse"
    assert ascii_fold("cœur") == "coeur"
    assert ascii_fold("Đặng") == "dang"


def test_ascii_fold_strips_ordinary_diacritics():
    assert ascii_fold("Erdős") == "erdos"
    assert ascii_fold("Gyárfás") == "gyarfas"


def test_ascii_fold_handles_empty_and_none():
    assert ascii_fold("") == ""
    assert ascii_fold(None) == ""  # type: ignore[arg-type]


def test_ascii_fold_is_idempotent():
    once = ascii_fold("Odrzywołek")
    assert ascii_fold(once) == once


# --------------------------------------------------------------------- paths

def test_experiments_root_is_this_repo():
    assert (EXPERIMENTS_ROOT / "_lib" / "paths.py").exists()


def test_experiment_resolves_a_real_sibling():
    assert experiment("ms13-campaign").is_dir()


def test_experiment_raises_on_unknown():
    try:
        experiment("no-such-experiment")
    except FileNotFoundError:
        pass
    else:
        raise AssertionError("expected FileNotFoundError")


def test_spokes_root_honours_env(monkeypatch=None):
    import os
    prev = os.environ.get("EXPERIMENTS_SPOKES_ROOT")
    try:
        with tempfile.TemporaryDirectory() as d:
            os.environ["EXPERIMENTS_SPOKES_ROOT"] = d
            assert spokes_root() == Path(d).resolve()
            assert spoke("remax") == Path(d).resolve() / "remax"
    finally:
        if prev is None:
            os.environ.pop("EXPERIMENTS_SPOKES_ROOT", None)
        else:
            os.environ["EXPERIMENTS_SPOKES_ROOT"] = prev


def test_spoke_does_not_require_existence():
    assert spoke("definitely-not-checked-out").name == "definitely-not-checked-out"


def test_pages_rehost_points_old_location_at_site():
    """References to austegard.com/experiments/ (absolute, or root-relative in a quoted URL) move to SITE."""
    from _lib.pages_site import rehost, SITE
    src = ('<meta content="https://austegard.com/experiments/og/a.jpg"><script src="/experiments/gpu-bridge/web/relay.js">'
           "import('/experiments/x/y.js'); url(/experiments/z.png) /experiments/ in prose")
    out = rehost(src)
    assert f'content="{SITE}og/a.jpg"' in out and 'src="/gpu-bridge/web/relay.js"' in out
    assert "import('/x/y.js')" in out and "url(/z.png)" in out and " /experiments/ in prose" in out


def test_pages_index_merges_2027_set(monkeypatch):
    """experiment27's pages join the index and pages.json, marked 2027 and with their own absolute image."""
    import _lib.pages_site as ps
    e = {"title": "Z page", "blurb": "b", "experiment": "z", "added": "2027-01-02", "repo": "experiment27",
         "url": "https://experiment27.austegard.com/z/", "image": "https://experiment27.austegard.com/z/og.jpg"}
    monkeypatch.setattr(ps, "pages_2027", lambda: [e])
    with tempfile.TemporaryDirectory() as d:
        out = Path(d) / "site"
        ps.build(out)
        index = (out / "index.html").read_text(encoding="utf-8")
        assert 'href="https://experiment27.austegard.com/z/"' in index and ">2027</span>" in index
        assert "(1 so far)" in index
        got = [x for x in json.loads((out / "pages.json").read_text())["pages"] if x["repo"] == "experiment27"]
        assert got == [dict(got[0], url=e["url"], image=e["image"], external=True)]
    monkeypatch.setattr(ps, "pages_2027", lambda: None)
    with tempfile.TemporaryDirectory() as d:
        ps.build(Path(d) / "site")
        assert "could not be read" in (Path(d) / "site" / "index.html").read_text(encoding="utf-8")


def test_pages_manifest_builds():
    """Every page pages.json lists exists and copies; a dead entry fails here before CI deploys."""
    from _lib.pages_site import build
    with tempfile.TemporaryDirectory() as d:
        out = Path(d) / "site"
        build(out)
        assert (out / "index.html").is_file() and (out / "404.html").is_file()
        manifest = json.loads((EXPERIMENTS_ROOT / "pages.json").read_text(encoding="utf-8"))
        for e in manifest["pages"]:
            paths = e.get("path") or []
            for rel in [paths] if isinstance(paths, str) else paths:
                target = out / rel
                assert target.exists(), rel
                if target.is_dir():
                    assert (target / "index.html").is_file(), rel


def test_every_web_dir_is_listed():
    """Every experiment `web` directory with an HTML page is in pages.json, or under `unlisted` with a reason.
    formant-whistle and basil-webgpu's pages were found missing from the listing by hand; this is the check."""
    from _lib.pages_site import unlisted_web_dirs
    manifest = json.loads((EXPERIMENTS_ROOT / "pages.json").read_text(encoding="utf-8"))
    assert all(isinstance(v, str) and v.strip() for v in manifest.get("unlisted", {}).values())
    assert unlisted_web_dirs(manifest) == []


def test_every_page_has_an_added_date():
    """`added` orders the Experiments page (and austegard.com's district card) newest first."""
    import re as _re
    manifest = json.loads((EXPERIMENTS_ROOT / "pages.json").read_text(encoding="utf-8"))
    bad = [e["title"] for e in manifest["pages"] if not _re.fullmatch(r"\d{4}-\d{2}-\d{2}", e.get("added") or "")]
    assert bad == []


def test_pages_moved_entries_redirect():
    """A page that moved off this site keeps its old address: _redirects sends it, and the paths below it, to the new one."""
    from _lib.pages_site import redirects
    e = {"title": "x", "url": "https://austegard.com/x/", "moved_from": "x/web"}
    assert redirects({"pages": [e, {"title": "y", "path": "y/web"}]}) == [
        "/x/web https://austegard.com/x/ 301", "/x/web/* https://austegard.com/x/:splat 301"]
    manifest = json.loads((EXPERIMENTS_ROOT / "pages.json").read_text(encoding="utf-8"))
    for e in manifest["pages"]:
        if e.get("moved_from"):
            assert "url" in e, f"{e['title']}: moved_from needs url"
            assert not (EXPERIMENTS_ROOT / e["moved_from"]).exists(), f"{e['moved_from']} still holds the page that moved"


def test_pages_sitemap_lists_served_pages():
    """The build writes sitemap.xml and pages.json, which the austegard.com search crawler reads."""
    from _lib.pages_site import build, SITE
    with tempfile.TemporaryDirectory() as d:
        out = Path(d) / "site"
        build(out)
        sitemap = (out / "sitemap.xml").read_text(encoding="utf-8")
        index = json.loads((out / "pages.json").read_text(encoding="utf-8"))["pages"]
        local = [p for p in index if not p["external"]]
        assert local and all(p["url"].startswith(SITE) for p in local)
        assert all(f"<loc>{p['url']}</loc>" in sitemap.replace("&amp;", "&") for p in local)
        assert f"<loc>{SITE}</loc>" in sitemap


def test_gpulease_exclusive_waits_and_drains_shared():
    """An exclusive lease waits for a shared holder, and a shared request queues behind it."""
    import subprocess, tempfile, time
    d = tempfile.mkdtemp()
    env = dict(os.environ, GPULEASE_DIR=d)
    root = str(Path(__file__).resolve().parents[2])
    log = os.path.join(d, "ev")
    def child(name, ex, hold):
        code = (f"import sys,time; sys.path.insert(0,{root!r}); from _lib.gpulease import lease\n"
                f"with lease({name!r}, exclusive={ex}):\n"
                f"    open({log!r},'a').write('{name}+\\n'); time.sleep({hold})\n"
                f"open({log!r},'a').write('{name}-\\n')")
        return subprocess.Popen([sys.executable, "-c", code], env=env)
    a = child("A", False, 1.5); time.sleep(0.4)
    b = child("B", True, 1.0); time.sleep(0.6)
    c = child("C", False, 0.2)
    for p in (a, b, c):
        assert p.wait(timeout=30) == 0
    ev = open(log).read().split()
    assert ev.index("B+") > ev.index("A-"), ev
    assert ev.index("C+") > ev.index("B-"), ev


if __name__ == "__main__":
    fns = [(n, f) for n, f in sorted(globals().items())
           if n.startswith("test_") and callable(f)]
    failed = 0
    for name, fn in fns:
        try:
            fn()
        except Exception as e:  # noqa: BLE001 - test runner reports and continues
            failed += 1
            print(f"FAIL {name}: {type(e).__name__}: {e}")
    print(f"\n{len(fns) - failed}/{len(fns)} passed")
    sys.exit(1 if failed else 0)
