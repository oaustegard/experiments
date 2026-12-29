#!/bin/sh
# Benchmark on a Colab GPU session made with `colab new -s NAME --gpu T4` and set up once with
#   colab exec -s NAME --timeout 380 -f run/colab/setup.py
# then:  run/colab/run.sh NAME OUT.json ['{"only": [], "samples": ["taxi-3m"]}']   (options of bench()). It needs an ssh client and key here (docs/colab.md in claude-workspace). Stop the session yourself: colab stop -s NAME
# Colab allows one ssh connection a session and keeps the last one for a while after it ends, answering 429 until then. Its
# --force option can drop the new connection too, so this waits and tries again.
set -e
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../.." && pwd); d=$(mktemp -d)
mkdir "$d/cf"; cp -r "$root/web" "$root/run" "$d/cf/"; tar -C "$d" -czf "$d/cf.tgz" cf
colab upload -s "$1" "$d/cf.tgz" /content/cf.tgz
cmd="pkill -f [_]bench.py; pkill -f [h]eadless_shell; cd /content && rm -rf cf && tar xzf cf.tgz && BENCH='${3:-{\}}' python3 cf/run/colab/bench.py"
for try in 1 2 3 4 5 6 7 8 9 10; do
  if colab ssh -s "$1" -- "$cmd" </dev/null 2>"$d/err"; then break; fi
  cat "$d/err" >&2; grep -q "HTTP 429" "$d/err" || exit 1; [ $try = 10 ] && exit 1; sleep 12
done
colab download -s "$1" /content/cf/bench.json "$2"
