#!/bin/bash
# Renders the takeoff film: ./takeoff.sh [width height samples]. Stop and restart it freely, finished frames are kept in render-<size>/.
set -e; cd "$(dirname "$0")"; W=${1:-1280} H=${2:-800} SPP=${3:-48} D=render-${1:-1280}x${2:-800}-${3:-48}
g++ -O3 -march=native -ffast-math -fopenmp -w takeoff.cpp -o takeoff; mkdir -p $D/plates $D/frames
# the landscape: one clean picture, and seven grainier ones 0.9 s apart that carry the drift of mist and water
[ -f $D/plates/p6.raw ] || ./takeoff bg $W $H 0 0 96 $D/plates/hi.raw $(for i in 0 1 2 3 4 5 6; do python3 -c "print(round($i*.9,1), 24, '$D/plates/p$i.raw')"; done)
for a in $(seq 0 20 239); do
  todo=$(for i in $(seq $a $((a+19))); do f=$(printf "$D/frames/%04d.png" $i); [ -f $f ] || echo $i; done); [ -z "$todo" ] && continue
  ./takeoff fly $W $H $SPP $D/plates $D/frames/ 48 7 0.9 $todo
  for i in $todo; do printf "$D/frames/%04d\n" $i; done | xargs -P4 -I{} python3 post.py $W $H {}.raw {}.png 1.15
done
ffmpeg -v error -y -framerate 48 -i $D/frames/%04d.png -c:v libx264 -crf 17 -preset slow -pix_fmt yuv420p -movflags +faststart $D/takeoff.mp4
