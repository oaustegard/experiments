"""Print one JSON line per public-API result. Run with PYTHONPATH pointing at a copy of packaging."""
import itertools, json, pickle, sys
from packaging.markers import *; from packaging.requirements import Requirement
from packaging.specifiers import *; from packaging.utils import *; from packaging.version import Version
import packaging.markers as mk
out = {}
def rec(k, f):
    try: r = f()
    except Exception as e: r = f"!{type(e).__name__}: {e}"
    out[k] = repr(r)
V = [e + r + s + l for e in ("", "1!") for r in ("0", "0.0", "1", "1.0", "1.0.0", "1.0.1", "1.1", "2") for s in
     ("", "a1", "a1.post1", "a2.dev0", "rc1", ".dev0", ".dev1", ".dev2", ".post0", ".post1", ".post1.dev0", ".post1.dev1", ".post2.dev0", "-1", "-0")
     for l in ("", "+a", "+10", "+9.b")]
V = V[:480:1] + V[480::3] + ["v1.0", " 1.0 ", "1.0-ALPHA", "1.0.rev3", "1.0c", "0!1.0", "bogus", ""]
P = [Version(v) for v in V if v not in ("bogus", "")]
for v in V:
    rec("V " + v, lambda: (lambda x: (str(x), repr(x), x.public, x.base_version, x.local, x.pre, x.post, x.dev, x.release, x.epoch, x.is_prerelease,
        str(x.__replace__(local=None)), str(x.__replace__(epoch=0)), str(pickle.loads(pickle.dumps(x)))))(Version(v)))
    rec("cv " + v, lambda: (canonicalize_version(v), canonicalize_version(v, strip_trailing_zero=False)))
rec("order", lambda: [str(x) for x in sorted(P)])
rec("eq", lambda: ["".join("01"[a == b] + "01"[a < b] for b in P[::7]) for a in P[::3]])
rec("hash", lambda: [[hash(a) == hash(b) for b in P if a == b].count(False) for a in P])
bases = ["0", "0.dev0", "0a1", "0.0", "1", "1.0", "1.0.0", "1.0a1", "1.0a1.post1", "1.0.dev0", "1.0.dev1", "1.0.post0", "1.0.post1", "1.0.post1.dev0", "1.1", "1!1.0", "1.0A1", "0!1.0"]
S = [o + b for o in (">=", "<=", ">", "<", "==", "!=", "===") for b in bases] + [o + b for o in ("==", "!=") for b in ("1.*", "1.0.*", "0.*", "1!1.*", "1.0+a", "1.0+10", "1.0+9.b")] + \
    ["~=1.0", "~=1.0.0", "~=1!1.0", "~=1.0a1", "~=1.0.post1", "~=0.0", "~=0.0.1", "===foobar", "===1.0.*", "===FOOBAR", "===a===b", "=== 1.0"]
items = V[:240:3] + V[1:240:7] + V[-8:] + V[-70:-8:5] + ["foobar", "FooBar", "1.0.*", "a===b", "1.0A1"]
def probe(k, s, pre):
    for a in (None, True, False):
        rec(f"{k} f {pre} {a}", lambda: list(s.filter(items, prereleases=a)))
        rec(f"{k} f1 {pre} {a}", lambda: [list(s.filter([i], prereleases=a)) for i in items])
        rec(f"{k} c {pre} {a}", lambda: "".join("01"[s.contains(i, prereleases=a)] for i in items))
for t in S:
    for pre in (None, True, False):
        rec(f"S {t} {pre}", lambda: (lambda s: (str(s), repr(s), s.prereleases))(Specifier(t, pre)))
        probe("S " + t, Specifier(t, pre), pre)
specs = [Specifier(t) for t in S]
rec("Seq", lambda: ["".join("01"[a == b] + "01"[a != b or hash(a) == hash(b)] for b in specs) for a in specs])
pool = S[::2] + S[-9:]
sets = [""] + S[::5] + [f"{a},{b}" for a, b in itertools.product(S, pool)] + ["==1.0.0,==1.0", ">1.0,<1.0.post1.dev1", ">=1.0a1.post1,<1.0.post1", "!=1.0,!=1.1,<2", "!=1.0,!=1.0.post1,!=1.1,>=1,<2"]
for n, t in enumerate(sets):
    for pre in (None, True, False):
        s = SpecifierSet(t, pre)
        rec(f"SS {t} {pre}", lambda: (s.is_unsatisfiable(), s.prereleases, len(s)))
        rec(f"SS {t} {pre} str", lambda: str(SpecifierSet(t, pre)))
        if n % 9 == 0 or "," not in t or n > len(sets) - 6:
            probe("SS " + t, SpecifierSet(t, pre), pre)
            rec(f"SS {t} {pre} inst", lambda: [SpecifierSet(t, pre).contains(i, installed=True) for i in items])
            rec(f"SS {t} {pre} ver", lambda: [SpecifierSet(t, pre).contains(i) for i in P[::9]])
rel = [SpecifierSet(t) for t in sets[1::37] if "===" not in t]
rec("rel", lambda: ["".join("01"[a.is_subset(b)] + "01"[a.is_disjoint(b)] + "01"[a == b] for b in rel) for a in rel])
atoms = ["os_name=='a'", "os_name <= 'a'", "'a' in os_name", "python_version >= '3.9'", "python_full_version != '3.13.0a1'", "python_full_version == '3.13.*'", "python_full_version < '3.13'",
         "extra == 'Foo_Bar'", "'Foo_Bar' in extras", "'x' not in dependency_groups", "platform_python_implementation == 'CPython'", "python_implementation=='CPython'", "platform.python_implementation == 'CPython'",
         "implementation_version > '3.13.0a1'", "platform_release >= '6.0+x'", "python_full_version === '3.13.0A1'", "python_full_version ~= '3.13.0a1'"]
M = atoms + [f"{a} {o} {b}" for a, b in itertools.product(atoms[:9], atoms[:9:2]) for o in ("and", "or")] + \
    [f"({a} or {b}) and {c}" for a, b, c in itertools.product(atoms[:4], repeat=3)] + [f"(({a} or {b})) and {c}" for a, b, c in itertools.product(atoms[:2], repeat=3)] + ["  os_name  ==  'a'  ", "( os_name=='a' )", "os_name=='a' )", "(os_name=='a'"]
envs = [{"os_name": n, "python_full_version": f, "python_version": "3.13", "platform_release": "6.0", "implementation_version": f, "extra": x, "platform_python_implementation": "CPython"}
        for n in ("a", "b", "0") for f in ("3.13.0a1", "3.13.0", "3.9.1", "3.13.0+") for x in ("foo.bar", "", None)]
ms = []
for t in M:
    rec("M " + t, lambda: (str(Marker(t)), repr(Marker(t))))
    for c in ("metadata", "lock_file", "requirement"):
        rec(f"M {t} {c}", lambda: [Marker(t).evaluate(e | ({"extras": {"foo_bar", "x"}} if c == "lock_file" else {}), c) for e in envs])
    rec("Mr " + t, lambda: (lambda r: (str(r), r.marker == Marker(t), hash(r) == hash(Requirement(str(r)))))(Requirement("foo ; " + t)))
    rec("Mu " + t, lambda: str(Requirement("foo[B,a] @ https://x.y/z ; " + t)))
    try: ms.append(Marker(t))
    except Exception: pass
rec("Mc", lambda: [(str(a & b), str(a | b), a == b, [(a & b).evaluate(e) for e in envs[:3]] if "extras" not in str(a & b) and "dep" not in str(a & b) else 0) for a in ms[::9] for b in ms[::11]])
for r in ["foo", "Foo_bar[A_b,c.D]>=1 , <2", "foo (>=1,<2)", "foo( >=1 )", "foo>=1,", "foo >=1 <2", "foo==1.0.0", "foo==1.0", "foo[a-b]", "foo[A_b]", "foo @ https://x.y/z", "foo~=1", "foo==1.0+a ,!=2"]:
    rec("R " + r, lambda: (str(Requirement(r)), [Requirement(r) == Requirement(q) for q in ("foo", "foo==1", "FOO[a.b]")], [hash(Requirement(r)) == hash(Requirement(q)) for q in ("foo", "foo==1", "FOO[a.b]")]))
for n in ["a", "A", "a_b", "a..b", "a-_.b", "a----b", "a-----b", "-a", "a-", "é", "İx_y", "ΑΣ", "ΑΣ_b", "ẞ.", "", "a b", "_", "ǅ-.a"]:
    rec("N " + n, lambda: (canonicalize_name(n), is_normalized_name(n), canonicalize_name(n, validate=True)))
    rec("N2 " + n, lambda: canonicalize_name(n))
    rec("N3 " + n, lambda: is_normalized_name(n))
for w in ["foo-1.0-py3-none-any.whl", "Foo_b-1.0.0-1a-py2.py3-none-any.whl", "foo-1.0.tar.gz", "foo-bar-1.0.zip"]:
    rec("W " + w, lambda: (parse_wheel_filename if w.endswith("whl") else parse_sdist_filename)(w)[:3])
for args in itertools.product((0, 1), ((0,), (1, 0)), (None, ("alpha", 1), ("RC", 0)), (None, 0), (None, 2), (None, "a.1")):
    rec(f"fp {args}", lambda: str(Version.from_parts(**dict(zip(("epoch", "release", "pre", "post", "dev", "local"), args)))))
for w in sys.argv[1:]:
    rec("witness " + w, lambda: eval(w))
print(json.dumps(out))
