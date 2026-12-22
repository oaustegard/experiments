#!/usr/bin/env python3
"""Compile the COBOL PHP interpreter to WebAssembly.

usage: build_wasm.py --interp DIR --deps DIR --out DIR [--jobs N] [--page DIR]

DEPS holds what build_deps.sh made: the GnuCOBOL source tree (gnucobol/), the
config.h that configure wrote for wasm32 (config/) and a wasm libgmp (prefix/).
OUT receives phpcob.js, phpcob.wasm and a copy of the runner, ../web/phprun.js.
--page also puts the two built files into the web page's folder, refreshes its COBOL
excerpt and stamps a new build name so that open tabs reload.

The COBOL is translated to C by cobc (-C), and emcc compiles the C. Calls by a
literal name become direct C calls (-fstatic-call). The one call by a variable
name (builtin dispatch) goes through libcob's dlsym lookup, which is renamed to
a generated table of every program in the interpreter.
"""
import argparse
import concurrent.futures
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

COBC_FLAGS = ["-free", "-O2", "-fnotrunc", "-fec=EC-BOUND-SUBSCRIPT", "-fstatic-call",
              "-fno-computed-goto"]  # wasm has no computed goto
CFLAGS = ["-O2", "-fsigned-char", "-w"]
LIBCOB = ["common", "move", "numeric", "strings", "intrinsic", "fileio", "call",
          "screenio", "reportio", "mlio", "termio", "cobgetopt"]
LDFLAGS = [
    "-sALLOW_MEMORY_GROWTH=1",
    "-sINITIAL_MEMORY=134217728",
    "-sTOTAL_STACK=33554432",
    "-sMODULARIZE=1",
    "-sEXPORT_NAME=createPhpcob",
    "-sENVIRONMENT=web,worker,node",
    "-sINVOKE_RUN=0",
    "-sEXPORTED_FUNCTIONS=['_run_php']",
    "-sEXIT_RUNTIME=1",
    "-sEXPORTED_RUNTIME_METHODS=['FS']",
    "-sFORCE_FILESYSTEM=1",
]


# Table sizes for the browser: (file, old, new, occurrences). The native build keeps
# its 192 MB string heap and 3M array slots; a phone should not have to reserve them.
# Every limit check that names a size is rewritten with it, and the build stops if a
# pattern no longer occurs exactly as often as listed.
SHRINK = [
    ("copy/state.cpy", "PIC X(201326592) EXTERNAL.", "PIC X(67108864) EXTERNAL.", 1),
    ("src/util.cob", "> 201000000", "> 66900000", 2),
    ("copy/state.cpy", "g-ent OCCURS 3000000", "g-ent OCCURS 750000", 1),
    ("copy/state.cpy", "g-bkt BINARY-LONG OCCURS 3000000", "g-bkt BINARY-LONG OCCURS 750000", 1),
    ("src/arr.cob", "2999000", "749000", 4),
    ("src/builtins/array_unshift.cob", "2999000", "749000", 1),
    ("copy/state.cpy", "g-arr OCCURS 500000", "g-arr OCCURS 125000", 1),
    ("copy/state.cpy", "mk-arr   BINARY-LONG OCCURS 500000", "mk-arr   BINARY-LONG OCCURS 125000", 1),
    ("src/arr.cob", ">= 499999", ">= 124999", 1),
    ("copy/state.cpy", "g-stk OCCURS 1000000", "g-stk OCCURS 250000", 1),
    ("src/vmcall.cob", "+ 1000 > 1000000", "+ 1000 > 250000", 1),
    ("copy/state.cpy", "g-box OCCURS 1000000", "g-box OCCURS 250000", 1),
    ("copy/state.cpy", "mk-bgen  BINARY-LONG OCCURS 1000000", "mk-bgen  BINARY-LONG OCCURS 250000", 1),
    ("copy/state.cpy", "mk-cnt   BINARY-LONG OCCURS 1000000", "mk-cnt   BINARY-LONG OCCURS 250000", 1),
    ("src/vmdim.cob", ">= 999999", ">= 249999", 1),
    ("copy/state.cpy", "g-uo OCCURS 300000", "g-uo OCCURS 75000", 1),
    ("src/calls.cob", "g-nuobj >= 300000", "g-nuobj >= 75000", 1),
    ("copy/state.cpy", "g-gn OCCURS 30000", "g-gn OCCURS 8000", 1),
    ("src/gen.cob", "g-ngen >= 30000", "g-ngen >= 8000", 1),
]


def web_sources(interp, stage):
    """Copy the interpreter into stage with the browser table sizes."""
    for sub in ("src", "copy"):
        shutil.rmtree(stage / sub, ignore_errors=True)
        shutil.copytree(interp / sub, stage / sub)
    for name, old, new, count in SHRINK:
        f = stage / name
        text = f.read_text(errors="surrogateescape")
        if text.count(old) != count:
            sys.exit(f"{name}: expected {count} of {old!r}, found {text.count(old)}; update SHRINK")
        f.write_text(text.replace(old, new), errors="surrogateescape")
    return stage


RUNNER = Path(__file__).resolve().parent.parent / "web" / "phprun.js"
PAGE_SOURCES = ["app.js", "examples.js", "index.html", "phprun.js", "style.css", "worker.js"]


def assemble_page(page, out, interp):
    for name in ("phpcob.js", "phpcob.wasm"):
        shutil.copy(out / name, page / name)
    vm = (interp / "src" / "vm.cob").read_text(errors="replace")
    parts = []
    for start, end in (("DISPATCH.", "L-CONST."), ("L-BIN.", "L-UN."), ("L-ECHO.", "L-CAST.")):
        a = vm.index("\n" + start) + 1
        parts.append(vm[a:vm.index("\n" + end, a) + 1])
    (page / "excerpt.txt").write_text("*> from src/vm.cob, the virtual machine (excerpt)\n" + "".join(parts))

    build_line = re.compile(r'const BUILD = "[^"]*";')
    digest = hashlib.sha256((page / "phpcob.wasm").read_bytes())
    versioned = re.compile(r'(src="phprun\.js)(\?v=[^"]*)?"')
    for name in PAGE_SOURCES + sorted(f"examples/{p.name}" for p in (page / "examples").glob("*.php")):
        text = build_line.sub("", (page / name).read_text())
        digest.update(versioned.sub(r'\1"', text).encode())
    build = f"{datetime.date.today():%Y-%m-%d}-{digest.hexdigest()[:7]}"
    app = page / "app.js"
    text, n = build_line.subn(f'const BUILD = "{build}";', app.read_text())
    if n != 1:
        sys.exit("app.js: expected one BUILD constant")
    app.write_text(text)
    index = page / "index.html"
    index.write_text(versioned.sub(lambda m: f'{m.group(1)}?v={build}"', index.read_text()))
    (page / "build.json").write_text(json.dumps({"build": build}) + "\n")
    return build


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        sys.exit(f"FAILED: {' '.join(map(str, cmd))}\n{r.stdout[-3000:]}\n{r.stderr[-3000:]}")
    return r


def encode(name):
    """GnuCOBOL's C name for a PROGRAM-ID (hyphens become two underscores)."""
    out = name.replace("-", "__")
    return "_" + out if out[0].isdigit() else out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--interp", required=True)
    ap.add_argument("--deps", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--jobs", type=int, default=os.cpu_count() or 4)
    ap.add_argument("--page")
    a = ap.parse_args()
    interp, deps, out = Path(a.interp).resolve(), Path(a.deps).resolve(), Path(a.out).resolve()
    interp = web_sources(interp, out / "interp")
    gen, obj = out / "c", out / "obj"
    for d in (gen, obj):
        d.mkdir(parents=True, exist_ok=True)
        for old in d.iterdir():
            old.unlink()

    src = sorted((interp / "src").glob("*.cob")) + sorted((interp / "src" / "builtins").glob("*.cob"))
    main_src = interp / "src" / "main.cob"
    cob_src = deps / "gnucobol"
    includes = [f"-I{gen}", f"-I{deps / 'config'}", f"-I{cob_src}", f"-I{deps / 'prefix' / 'include'}"]

    programs = []
    for s in src:
        text = s.read_text(errors="replace")
        found = re.findall(r"^\s*PROGRAM-ID\.\s+([A-Za-z0-9_-]+?)\.?(?:\s|$)", text, re.M | re.I)
        if s != main_src:
            programs += found

    def translate(s):
        # src/x.cob and src/builtins/x.cob may both exist, so the folder is part of the name
        c = gen / (f"bi_{s.stem}.c" if s.parent.name == "builtins" else f"{s.stem}.c")
        kind = "-x" if s == main_src else "-m"
        run(["cobc", "-C", kind, *COBC_FLAGS, "-I", str(interp / "copy"), "-o", str(c), str(s)], cwd=gen)
        # cobc sets one shared temporary field in two arguments of the same call, which only works
        # when the compiler evaluates arguments right to left (GCC does, clang does not). A compound
        # literal gives every use its own field.
        text = c.read_text(errors="surrogateescape")
        include = "#include <libcob.h>\n"
        if text.count(include) != 1:
            sys.exit(f"{c.name}: expected one {include.strip()!r}")
        c.write_text(text.replace(include, include + "#undef COB_SET_FLD\n"
                     "#define COB_SET_FLD(v,x,y,z) (&(cob_field){(x), (y), (z)})\n"),
                     errors="surrogateescape")
        return c

    with concurrent.futures.ThreadPoolExecutor(a.jobs) as ex:
        cfiles = list(ex.map(translate, src))

    # builtin dispatch: a sorted table that libcob searches instead of dlsym()
    names = sorted({encode(p) for p in programs})
    table = ['#include <stdlib.h>', '#include <string.h>']
    table += [f"extern void {n}(void);" for n in names]
    table += ["struct entry { const char *name; void (*fn)(void); };",
              "static const struct entry table[] = {"]
    table += [f'  {{"{n}", {n}}},' for n in names]
    table += ["};",
              "static int cmp(const void *k, const void *e)",
              "{ return strcmp((const char *)k, ((const struct entry *)e)->name); }",
              "void *phpcob_dlopen(const char *file, int mode) { (void)mode; return file ? NULL : (void *)1; }",
              "void *phpcob_dlsym(void *handle, const char *name)",
              "{ const struct entry *e = bsearch(name, table, sizeof table / sizeof *table, sizeof *table, cmp);",
              "  (void)handle; return e ? (void *)e->fn : NULL; }",
              'char *phpcob_dlerror(void) { return "no such program"; }',
              "int phpcob_dlclose(void *handle) { (void)handle; return 0; }"]
    (gen / "dispatch_table.c").write_text("\n".join(table) + "\n")

    # emscripten 3.1.6 exports "main" but clang 15 names it __main_argc_argv, so the page
    # calls run_php(). With a request file present it serves the web script, else it runs
    # /main.php as a command-line script
    (gen / "entry.c").write_text(
        "#include <unistd.h>\n"
        "int phpcob_main(int argc, char **argv);\n"
        "int run_php(void) {\n"
        '    static char a0[] = "phpcob", cli[] = "/main.php";\n'
        '    static char web[] = "/var/www/index.php", req[] = "/tmp/phpcob-request";\n'
        "    static char *cli_argv[] = { a0, cli, 0 };\n"
        "    static char *web_argv[] = { a0, web, req, 0 };\n"
        "    if (access(req, R_OK) == 0) return phpcob_main(3, web_argv);\n"
        "    return phpcob_main(2, cli_argv);\n"
        "}\n")

    jobs = []
    for c in cfiles + [gen / "dispatch_table.c", gen / "entry.c"]:
        jobs.append((c, obj / f"{c.stem}.o", ["-Dmain=phpcob_main"] if c.name == "main.c" else []))
    # At exit libcob calls every program's cancel function with one argument. A program with
    # parameters has a longer signature, which wasm traps on, so the calls are removed.
    common = (cob_src / "libcob" / "common.c").read_text(errors="surrogateescape")
    patched, n = re.subn(r"\(void\)cancel_func \(-[12]0\);", "(void)cancel_func;", common)
    if n != 2:
        sys.exit(f"expected 2 cancel calls in libcob/common.c, found {n}")
    # EXTERNAL tables: memory from sbrk has never been used, so it is already zero. calloc
    # would write every page of it on each run (200 ms). The process exits without freeing.
    for old, new in [("eptr->ext_alloc = cob_malloc ((size_t)exlength);",
                      "eptr->ext_alloc = sbrk ((exlength + 15) & ~15);\n"
                      "\tif (eptr->ext_alloc == (void *)-1) cob_fatal_error (COB_FERROR_MEMORY);"),
                     ("cob_free (q->ext_alloc);", "(void)q->ext_alloc;")]:
        if patched.count(old) != 1:
            sys.exit(f"libcob/common.c: expected one {old!r}")
        patched = patched.replace(old, new)
    patched = "#include <unistd.h>\n" + patched
    (gen / "libcob_common_patched.c").write_text(patched, errors="surrogateescape")

    rename = [f"-D{f}=phpcob_{f}" for f in ("dlopen", "dlsym", "dlerror", "dlclose")]
    for f in LIBCOB:
        c = gen / "libcob_common_patched.c" if f == "common" else cob_src / "libcob" / f"{f}.c"
        jobs.append((c, obj / f"libcob_{f}.o",
                     ["-DHAVE_CONFIG_H", f"-I{cob_src / 'libcob'}"] + (rename if f in ("call", "common") else [])))

    def compile_c(job):
        c, o, extra = job
        run(["emcc", *CFLAGS, *includes, *extra, "-c", str(c), "-o", str(o)])
        return o

    with concurrent.futures.ThreadPoolExecutor(a.jobs) as ex:
        objects = list(ex.map(compile_c, jobs))

    r = run(["emcc", "-O2", *os.environ.get("EMCC_EXTRA", "").split(), *map(str, objects), str(deps / "prefix" / "lib" / "libgmp.a"), "-lm",
             *LDFLAGS, "-o", str(out / "phpcob.js")])
    for line in (r.stdout + r.stderr).splitlines():
        if "warning" in line:
            print(line)
    shutil.copy(RUNNER, out / "phprun.js")
    wasm = out / "phpcob.wasm"
    print(f"built {wasm} ({wasm.stat().st_size:,} bytes) from {len(src)} COBOL sources, {len(names)} callable programs")
    if a.page:
        print(f"page build {assemble_page(Path(a.page).resolve(), out, interp)}")


if __name__ == "__main__":
    main()
