#!/bin/sh
# Build web/codec/lzma.wasm from the xz v5.4.5 tag with clang alone.
#   git clone --depth 1 --branch v5.4.5 https://github.com/tukaani-project/xz /tmp/jail/xz
# No configure, autogen, cmake or make: config.h and the source list are hand-written here.
# Usage: sh build.sh [XZ_DIR]   (default /tmp/jail/xz)
set -eu
here=$(cd "$(dirname "$0")" && pwd)
xz=${1:-/tmp/jail/xz}
L=$xz/src/liblzma
obj=$(mktemp -d)
CF="--target=wasm32 -ffreestanding -nostdlibinc -fno-builtin -mbulk-memory -O2 -DHAVE_CONFIG_H -include $here/config.h
 -I$here -I$here/include -I$xz/src/common -I$L/api -I$L/common -I$L/check -I$L/lz -I$L/lzma -I$L/rangecoder -I$L/simple -I$L/delta"
objs=
for f in $(cat "$here/sources.txt"); do
  o=$obj/$(echo "$f" | tr / _).o
  clang $CF -c "$L/$f" -o "$o"
  objs="$objs $o"
done
clang $CF -c "$here/shim.c" -o "$obj/shim.o"
wasm-ld --no-entry --export-memory --export=lz_reset --export=lz_alloc --export=lz_raw --export=lz_xz \
  --initial-memory=1048576 --max-memory=4294967296 -z stack-size=262144 --strip-all -o "$here/../lzma.wasm" "$obj/shim.o" $objs
rm -rf "$obj"
ls -l "$here/../lzma.wasm"
