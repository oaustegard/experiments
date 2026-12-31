"""Second battery: the VersionRange set operations and to_specifier_set, which battery.py leaves out."""
import itertools, json, random
from packaging.specifiers import SpecifierSet
from packaging.version import Version
B = ["0", "0.0", "0.dev0", "1", "1.0", "1.0.0", "1.dev0", "1.0.dev1", "1a1", "1.0rc1.post1", "1.0.post0", "1.0.post1", "1.0.post1.dev0", "1.1.dev0", "1.0.0.1.dev0", "2", "2.dev0", "1!0", "1!0.dev0", "1!0.0.1.dev0", "1!1.dev0", "1!1.0+a"]
S = [o + b for b in B for o in (">=", "<=", ">", "<", "==", "!=") if "+" not in b or o in ("==", "!=")] + ["==1.*", "!=1.*", "==0.*", "==1!0.*", "!=1!0.0.*", "~=1.0", "~=1.0.post1", "~=1!1.0a1", "==1.0+a", "!=1.0+10"]
for n in (100, 126, 127, 128, 129):
    S += [f"{o}{e}{'0.' * n}1{s}" for e in ("", "1!") for o, s in ((">=", ".dev0"), ("<", ".dev0"), ("==", ""))]
S += [f"{a},{b}" for a, b in random.Random(1).sample(list(itertools.combinations(S[:138], 2)), 60)]
R = [(s, SpecifierSet(s).to_range()) for s in S]; items = [Version(b) for b in B]
out = {}
def rec(k, f):
    try: r = f()
    except Exception as e: r = f"!{type(e).__name__}: {e}"
    out[k] = repr(r)
def show(r): return (str(r), str(r.to_specifier_set()), "".join("01"[v in r] for v in items))
for s, r in R:
    rec(s, lambda: show(r)); rec("~" + s, lambda: show(r.complement() if hasattr(r, "complement") else ~r))
for (a, x), (b, y) in itertools.combinations(R, 2):
    rec(f"{a} | {b}", lambda: show(x | y)); rec(f"{a} & {b}", lambda: show(x & y)); rec(f"{a} ? {b}", lambda: (x == y, x.is_subset(y), x.is_disjoint(y)))
print(json.dumps(out))
