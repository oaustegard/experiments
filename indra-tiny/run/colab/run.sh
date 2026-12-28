#!/bin/sh
# The deskew A/B (web/bench_deskew.js) on a Colab GPU session made with `colab new -s NAME --gpu T4` and set up
# with `colab exec -s NAME --timeout 300 -f ../../../gpu-json/run/colab/setup.py`:
#   sh run/colab/run.sh NAME REF_DIR OUT.json
# REF_DIR is run/ref.py's output. Stop the session yourself: colab stop -s NAME
set -e
here=$(cd "$(dirname "$0")" && pwd); web=$(cd "$here/../../web" && pwd); d=$(mktemp -d)
mkdir -p "$d/it/ref"; cp -r "$web" "$d/it/web"; cp "$2"/*.u8 "$2"/*.json "$d/it/ref/"
tar -C "$d" -czf "$d/it.tgz" it
colab upload -s "$1" "$d/it.tgz" /content/it.tgz
echo 'import subprocess; print(subprocess.run("cd /content && rm -rf it && tar xzf it.tgz", shell=True))' > "$d/x.py"
colab exec -s "$1" --timeout 60 -f "$d/x.py"
colab exec -s "$1" --timeout 400 -f "$here/bench.py"
colab download -s "$1" /content/it/bench.json "$3"
