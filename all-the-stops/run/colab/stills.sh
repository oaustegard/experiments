#!/bin/sh
# run/colab/stills.sh SESSION OUTDIR JOBS.json [page.py]   (session made with `colab new -s SESSION --gpu T4` and gpu-json/run/colab/setup.py)
# Without the fourth argument: single stills through run/still.html. With page.py: the real page, driven step by step.
set -e
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../.." && pwd); d=$(mktemp -d); mkdir -p "$d/ats/run" "$2"
cp -r "$root/web" "$d/ats/"; cp "$root/run/still.html" "$d/ats/run/"; cp "$3" "$d/ats/jobs.json"; tar -C "$d" -czf "$d/ats.tgz" ats
colab upload -s "$1" "$d/ats.tgz" /content/ats.tgz > /dev/null
{ echo 'import subprocess; subprocess.run("cd /content && rm -rf ats && tar xzf ats.tgz", shell=True)'; cat "$here/${4:-stills.py}"; } > "$d/x.py"
colab exec -s "$1" --timeout 500 -f "$d/x.py"; colab download -s "$1" /content/ats/out.tgz "$d/out.tgz" > /dev/null; tar -C "$2" -xzf "$d/out.tgz" --strip-components=1; ls "$2"
