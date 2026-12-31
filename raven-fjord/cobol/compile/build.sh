#!/bin/bash
# Builds the page that compiles the COBOL in the browser: the COBOL compiler as WebAssembly, and one archive with it and Clang.
#
#   ./build.sh [BUILD-NAME]
#
# Run ../build.sh first; this uses the sources, Emscripten and libraries that it leaves in ../work. Also needs npm and xz.
# Steps that are already done are skipped.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); W=$HERE/../work; W=$(cd "$W" && pwd); T=$W/wasm; B=$W/browser
BUILD=${1:-$(date +%Y-%m-%d)}
[ -f "$W/src-wasm/libcob/.libs/libcob.a" ] || { echo "Run ../build.sh first"; exit 1; }
mkdir -p "$B"; cd "$B"
set +u; . "$W/emsdk/emsdk_env.sh" 2> /dev/null; set -u

if [ ! -f cobc.wasm ]; then
  echo "Building the COBOL compiler as WebAssembly"
  mkdir -p src-cobc && tar xf "$W/gnucobol.tar.xz" -C src-cobc --strip 1; cd src-cobc
  patch -s -p1 < "$HERE/../gnucobol-machine-arithmetic.patch"
  { emconfigure ./configure --host=wasm32-unknown-emscripten --prefix=/cobol --without-db --without-xml2 --without-json --without-curses \
      --disable-shared --enable-static --disable-nls CPPFLAGS="-I$T/include" LDFLAGS="-L$T/lib" CFLAGS="-Oz -w"
    emmake make -C lib -j4; emmake make -C libcob -j4 libcob.la; emmake make -C cobc -j4 cobc; } > make.txt 2>&1
  cd cobc
  emcc -Oz -w -o "$B/cobc.js" {cobc,ppparse,pplex,parser,scanner,config,reserved,error,tree,field,typeck,codegen,help,codeoptim,replace}.o \
    ../libcob/.libs/libcob.a "$T/lib/libgmp.a" ../lib/.libs/libsupport.a -sMODULARIZE -sEXPORT_NAME=makeCobc -sENVIRONMENT=worker,node \
    -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=4MB -sINVOKE_RUN=0 -sEXIT_RUNTIME -sFORCE_FILESYSTEM -sEXPORTED_RUNTIME_METHODS=FS,callMain,ENV
  cd "$B"
fi

fetch() { [ -d "$1" ] || { curl -sfL -o "$1.tgz" "$2"; echo "$3  $1.tgz" | sha256sum -c --quiet; mkdir "$1"; tar xf "$1.tgz" -C "$1" --strip 1; }; }
fetch clang https://registry.npmjs.org/@yowasp/clang/-/clang-22.0.0-git20695-13.tgz 1fb5582be2ef27b0d2452ea5972b59bbc64b6cbbf99c33c4ac3510c60f3f56d6
fetch xzwasm https://registry.npmjs.org/xzwasm/-/xzwasm-0.1.2.tgz f6bc6836e29a131fbbc6c79fe08117943178c057aba8f38767647807cb47eca3

echo "Finding the headers and library parts that the programs need"
# The C for a 32-bit machine. Its links also show which parts of the libraries are used, and give the start-up code.
for p in RAVEN DARKROOM; do
  cp "$HERE/../$p.cob" .
  node "$HERE/cobc_node.cjs" "$B" $p
  emcc -O1 -w -Wl,-Map=$p.map -I"$W/src-wasm" -I"$W/src-wasm/libcob" -I"$T/include" -o start-$p.js $p.c \
    "$W/src-wasm/libcob/.libs/libcob.a" "$T/lib/libgmp.a" -sMODULARIZE -sEXPORT_NAME=make$p -sENVIRONMENT=worker -sALLOW_MEMORY_GROWTH \
    -sINITIAL_MEMORY=160MB -sEXPORTED_FUNCTIONS=_$p,_cob_init,_malloc -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP32,HEAPF32,HEAPU32
  emcc -M -w -I"$W/src-wasm" -I"$W/src-wasm/libcob" -I"$T/include" $p.c > $p.dep
done
python3 "$HERE/make_page.py" "$W" "$BUILD"
