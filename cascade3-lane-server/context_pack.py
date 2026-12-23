"""What a lane needs to know before its first step, collected from the task text without a model.

`collect(task)` runs in the repository and returns (top level, tool calls, test command). The calls are the Read and Grep calls
that show the source of every function and class the task names, the module-level names and small helpers those use, and
the tests that mention the same modules. lane_agent.py runs them and starts the conversation as if the model had made
them: given the same source as text in the prompt, the model read the files again. In run 17 a lane spent 7 to 18 steps
finding these by hand.
"""
import ast
import json
import os
import re
import subprocess

TOTAL_LINES = 420   # source lines shown in all
ONE_DEF = 170       # a longer function is cut here
HELPER = 30         # a helper or constant longer than this is only named
TESTS = 3
CODE_EXT = (".py", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".go", ".rs", ".java", ".c", ".h", ".cpp", ".rb", ".sh")
OUTLINE = r"^ *(export |default |async |pub |static )*(function|class|def|fn|func|impl|struct|enum|interface) "


def git(*args):
    p = subprocess.run(["git", "-c", "safe.directory=*", *args], capture_output=True, text=True, errors="replace")
    return p.stdout if p.returncode == 0 else ""


def words(task):
    """Identifiers in the task, dotted names split; the ones that look like code come first."""
    found = dict.fromkeys(re.findall(r"[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*", task))
    code, plain = [], []
    for w in found:
        looks = "_" in w or "." in w or re.search(r"[a-z][A-Z]|[A-Z]{2}", w) or f"{w}(" in task or f"`{w}" in task
        (code if looks else plain).extend(w.split("."))
    return list(dict.fromkeys(code)), list(dict.fromkeys(plain))


def named_files(task, tracked):
    """Tracked files the task names, by full path or by an ending only one file has."""
    out = []
    for name in dict.fromkeys(re.findall(r"[\w./-]+\.\w{1,4}\b", task)):
        name = name.lstrip("./") if name.startswith("./") else name
        hits = [f for f in tracked if f == name] or [f for f in tracked if f.endswith("/" + name)]
        if len(hits) == 1 and hits[0].endswith(CODE_EXT) and hits[0] not in out:
            out.append(hits[0])
    return out


def is_test(path):
    base = os.path.basename(path)
    return (base.startswith("test_") or re.search(r"_test\.(py|go)$|\.(test|spec)\.\w+$", base) is not None
            or re.search(r"(^|/)(tests?|__tests__|spec)/", path) is not None)


def files_defining(names, tracked):
    """Source files that define a code-looking name, for a task that names no file."""
    names = [n for n in names if len(n) > 3][:20]
    if not names:
        return []
    rows = git("grep", "-l", "-E", r"^\s*(pub(\(\w+\))? |export |default |async )*(def|class|func|function|fn|struct|enum|type)( \([^)]*\))? ("
               + "|".join(map(re.escape, names)) + r")\b", "--", *("*" + e for e in CODE_EXT)).split("\n")
    return [f for f in rows if f in tracked and not is_test(f)][:3]


class Source:
    def __init__(self, path):
        self.path = path
        with open(path, errors="replace") as f:
            self.lines = f.read().split("\n")
        self.defs, self.names = [], {}      # (name, class name or "", node), module-level name -> node
        self.shown = set()
        tree = ast.parse("\n".join(self.lines))
        for n in tree.body:
            self._add(n)

    def _add(self, n):
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            self.defs.append((n.name, "", n))
            self.names[n.name] = n
            if isinstance(n, ast.ClassDef):
                for m in n.body:
                    if isinstance(m, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        self.defs.append((m.name, n.name, m))
                    elif isinstance(m, ast.Assign) and isinstance(m.value, ast.Call):   # name = property(_method)
                        self.defs += [(t.id, n.name, m) for t in m.targets if isinstance(t, ast.Name)]
        elif isinstance(n, (ast.Assign, ast.AnnAssign)):
            for t in n.targets if isinstance(n, ast.Assign) else [n.target]:
                for x in ast.walk(t):
                    if isinstance(x, ast.Name):
                        self.names[x.id] = n
        elif isinstance(n, (ast.If, ast.Try, ast.With)):
            for m in n.body + getattr(n, "orelse", []):
                self._add(m)

    def span(self, n):
        first = min([n.lineno] + [d.lineno for d in getattr(n, "decorator_list", [])])
        return first, n.end_lineno

    def show(self, n, limit=ONE_DEF):
        a, b = self.span(n)
        self.shown |= set(range(a, min(b, a + limit - 1) + 1))

    def spans(self, gap=6, most=8):
        """The shown lines as (first, last) ranges, close ones joined."""
        out = []
        for i in sorted(self.shown):
            if out and i <= out[-1][1] + gap:
                out[-1][1] = i
            else:
                out.append([i, i])
        return [x for x in out if x[1] > x[0] or len(out) <= most][:most]


# how a definition of NAME begins, in languages without a parser here
BEGINS = {
    "go": r"func (\([^)]*\) )?NAME\b|(type|var|const) NAME\b",
    "rs": r"(pub(\([\w:]+\))? )?((async|const|unsafe) )*(fn|struct|enum|trait|type|const|static|macro_rules!) NAME\b",
    "js": r"(export )?(default )?(async )?(function\*? ?|class |interface |type |enum )NAME\b"
          r"|(export )?(const|let|var) NAME\b.*(=>|function|[{(\[])\s*$|[\w.]+\.NAME = |NAME: (async )?function"
          r"|((static|async|get|set|private|public|protected) )*#?NAME\(.*\{$",
}
KIND = {".go": "go", ".rs": "rs", ".js": "js", ".mjs": "js", ".cjs": "js", ".ts": "js", ".tsx": "js"}


class TextSource(Source):
    """Definitions found by how their first line looks; one ends at the closing bracket with the same indentation."""
    def __init__(self, path):
        self.path, self.shown = path, set()
        self.begins = BEGINS[KIND[os.path.splitext(path)[1]]]
        with open(path, errors="replace") as f:
            self.lines = f.read().split("\n")

    def find(self, name):
        want = re.compile(r"\s*(?:" + self.begins.replace("NAME", re.escape(name)) + ")")
        return [self.extent(i) for i, line in enumerate(self.lines) if want.match(line)]

    def extent(self, i):
        line = self.lines[i]
        indent = line[:len(line) - len(line.lstrip())]
        end = i
        if not (line.count("{") + line.count("(") + line.count("[") == line.count("}") + line.count(")") + line.count("]")
                and re.search(r"[;})\]]\s*$", line)):
            end = next((j for j in range(i + 1, min(i + 2000, len(self.lines)))
                        if re.match(re.escape(indent) + r"[})\]]", self.lines[j]) and not self.lines[j].rstrip().endswith("{")), i)
        first = i
        while first and re.match(r"\s*(//|\*|/\*|#\[)", self.lines[first - 1]) and i - first < 25:
            first -= 1
        return first + 1, end + 1


def pick_text(src, code, plain, budget):
    found, path = [], set(re.findall(r"\w+", src.path))      # the words of the path are in every task that names the file
    for name in [w for w in code + [w for w in plain if len(w) > 3] if w not in path]:
        spans = src.find(name)
        if spans and len(spans) <= 4 and len(src.shown) < budget:
            found.append(name)
            for a, b in spans:
                src.shown |= set(range(a, min(b, a + ONE_DEF - 1) + 1))
    # one step out: small definitions in the same file that the shown code calls
    text = "\n".join(src.lines[i - 1] for i in sorted(src.shown))
    for name in list(dict.fromkeys(re.findall(r"\b([A-Za-z_]\w{2,})\(", text)))[:60]:
        if len(src.spans(most=99)) >= 8:        # spans() keeps the first eight: leave none of the named ones out
            break
        for a, b in src.find(name)[:1] if name not in found else []:
            if b - a < HELPER and len(src.shown) + b - a < budget:
                src.shown |= set(range(a, b + 1))
    return found


def other_tests(files, tracked):
    """(test files, command) for a change outside Python"""
    kind = KIND.get(os.path.splitext(files[0])[1]) if files else None
    here = os.path.dirname(files[0]) if files else ""
    stem = re.sub(r"\.\w+$", "", os.path.basename(files[0])) if files else ""
    near = sorted((f for f in tracked if is_test(f) and KIND.get(os.path.splitext(f)[1]) == kind),
                  key=lambda f: (stem not in os.path.basename(f), os.path.dirname(f) != here, f))
    if kind == "go":
        near = [f for f in near if os.path.dirname(f) == here]
        return near[:TESTS], f"go test ./{here}" if near else ""
    if kind == "rs":
        up = here
        while up and f"{up}/Cargo.toml" not in tracked:
            up = os.path.dirname(up)
        return near[:TESTS], f"cd {up or '.'} && cargo test -q"
    if kind == "js" and "package.json" in tracked:
        with open("package.json") as f:
            scripts = json.load(f).get("scripts") or {}
        name = next((k for k in ("test:unit", "unit", "test-unit", "mocha", "tests-only", "test") if k in scripts), None)
        return near[:TESTS], f"npm run -s {name}" if name else ""
    return [], ""


def pick(src, code, plain, budget):
    """Mark the definitions the task names, then what they use, within a budget of lines."""
    wanted, used = set(code) | set(plain), []
    by_class = {}
    for name, cls, n in src.defs:
        if name in wanted and not (name.startswith("__") and name not in code):
            by_class.setdefault(cls, []).append(n)
    named_classes = [n for n in by_class.get("", []) if isinstance(n, ast.ClassDef)]
    # a method that several classes have is shown for the classes the task names, else for all of them
    keep = {c.name for c in named_classes if c.name in by_class} or set(by_class) - {""}
    bases = {b.id for c in named_classes for b in c.bases if isinstance(b, ast.Name)}
    chosen = [n for n in by_class.get("", []) if not isinstance(n, ast.ClassDef)]
    for c in sorted(keep, key=lambda c: c not in {k.name for k in named_classes}):
        chosen += by_class.get(c, [])
    for c in named_classes:
        a, b = src.span(c)
        if b - a < ONE_DEF:             # a named class that fits is shown whole
            chosen.insert(0, c)
        elif c.name not in by_class:    # too long, and none of its methods is named
            chosen += [m for m in c.body if isinstance(m, (ast.FunctionDef, ast.AsyncFunctionDef)) and m.name == "__init__"]
    for c in bases & set(by_class):
        chosen += [n for n in by_class[c] if n not in chosen]
    for n in chosen:
        if len(src.shown) >= budget:
            break
        src.show(n)
        used.append(n)
    # one step out: module-level names and same-class helpers the shown code uses
    methods = {}
    for name, cls, n in src.defs:
        if cls:
            methods.setdefault((cls, name), n)
    for n in used:
        cls = next((c for name, c, m in src.defs if m is n), "")
        for x in ast.walk(n):
            h = src.names.get(x.id) or (methods.get((cls, x.id)) if cls and isinstance(n, ast.Assign) else None) if isinstance(x, ast.Name) else None
            if h is None and cls and isinstance(x, ast.Attribute) and isinstance(x.value, ast.Name) and x.value.id == "self":
                h = methods.get((cls, x.attr))
            if h is None or isinstance(h, ast.ClassDef) or h in used:
                continue
            a, b = src.span(h)
            if b - a < HELPER and len(src.shown) + b - a < budget:
                src.show(h)
    return [name for name, _, n in src.defs if n in used]


def related_tests(files, tracked):
    """Up to TESTS test files that mention the modules being changed, closest name and directory first."""
    stems = [re.sub(r"\.\w+$", "", os.path.basename(f)) for f in files if f.endswith(".py")]
    if not stems:
        return []
    hits = git("grep", "-l", "-w", "-E", "|".join(map(re.escape, stems)), "--", "*.py").split("\n")
    here = os.path.dirname(files[0])
    far = lambda f: -len(os.path.commonprefix([os.path.dirname(f).split("/"), here.split("/")]))
    return sorted((f for f in hits if f in tracked and is_test(f)),
                  key=lambda f: (not any(s in os.path.basename(f) for s in stems), far(f), f))[:TESTS]


def collect(task):
    tracked = git("ls-files").split("\n")
    known = set(tracked)
    code, plain = words(task)
    files = named_files(task, tracked) or files_defining(code, known)
    top = list(dict.fromkeys(f.split("/")[0] + ("/" if "/" in f else "") for f in tracked if f))[:60]
    calls, names, left = [], [], TOTAL_LINES
    files = [f for f in files if not is_test(f)][:4]
    for f in files:
        try:
            src = Source(f) if f.endswith(".py") else TextSource(f) if os.path.splitext(f)[1] in KIND else None
        except (SyntaxError, ValueError, RecursionError):
            src = None
        found = (pick_text if isinstance(src, TextSource) else pick)(src, code, plain, left) if src else []
        names += found
        if src and found:
            left -= len(src.shown)
            calls += [("Read", {"file_path": f, "offset": a, "limit": b - a + 1}) for a, b in src.spans()]
        else:
            calls.append(("Grep", {"pattern": OUTLINE, "path": f}))
    tests = related_tests(files, known)
    names = list(dict.fromkeys(n.strip("_") for n in names if len(n.strip("_")) > 3))[:12]
    if tests and names:
        calls.append(("Grep", {"pattern": "def test.*(" + "|".join(names) + ")", "path": tests[0]}))
    command = "python3 -m pytest -q -x -p no:cacheprovider " + " ".join(tests) if tests else ""
    if files and not files[0].endswith(".py"):
        tests, command = other_tests(files, known)
        if tests and names:
            calls.append(("Grep", {"pattern": "|".join(names), "path": tests[0]}))
    return " ".join(top), calls, command


if __name__ == "__main__":
    import sys
    print(*collect(sys.argv[1]), sep="\n")
