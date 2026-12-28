#!/bin/sh
# Benchmark on a Colab GPU session made with `colab new -s NAME --gpu T4`:
#   run/colab/run.sh NAME DATA_DIR OUT.json ['{"sizes":[...],"files":["twitter.json"],"fileBytes":16000000}']
# DATA_DIR holds the files named in "files". Stop the session yourself: colab stop -s NAME
set -e
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../.." && pwd); d=$(mktemp -d)
mkdir "$d/gj"; cp -r "$root/web" "$root/run" "$d/gj/"; cp -r "$2" "$d/gj/data"; [ -z "$SUITE" ] || cp -r "$SUITE" "$d/gj/suite"
printf '%s' "${4:-{\"sizes\":[16000,64000,256000,1000000,4000000,16000000,64000000],\"files\":[\"twitter.json\",\"canada.json\",\"citm_catalog.json\"],\"fileBytes\":16000000\}}" > "$d/gj/args.json"
tar -C "$d" -czf "$d/gj.tgz" gj
colab upload -s "$1" "$d/gj.tgz" /content/gj.tgz
echo 'import subprocess; print(subprocess.run("cd /content && rm -rf gj && tar xzf gj.tgz", shell=True))' > "$d/x.py"
colab exec -s "$1" --timeout 60 -f "$d/x.py"
colab exec -s "$1" --timeout 400 -f "$here/bench.py"
colab download -s "$1" /content/gj/bench.json "$3"
