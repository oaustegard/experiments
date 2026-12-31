#!/bin/bash
# Builds everything from source: the changed COBOL compiler, the WebAssembly programs, the page and a command-line program.
#
#   ./build.sh [BUILD-NAME]      BUILD-NAME is shown at the foot of the page
#
# Needs gcc, make, patch, python3, curl and the GMP headers (Debian and Ubuntu: libgmp-dev). Downloads and builds in work/,
# about 2 GB. Steps that are already done are skipped, so after a change to the COBOL it takes seconds.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); W=$HERE/work; N=$W/native; T=$W/wasm
BUILD=${1:-$(date +%Y-%m-%d)}
mkdir -p "$W" "$N/bin"; cd "$W"

fetch() { [ -f "$1" ] || curl -sfL -o "$1" "$2"; echo "$3  $1" | sha256sum -c --quiet; }
fetch gnucobol.tar.xz https://ftp.gnu.org/gnu/gnucobol/gnucobol-3.2.tar.xz 3bb48af46ced4779facf41fdc2ee60e4ccb86eaa99d010b36685315df39c2ee2
fetch gmp.tar.xz https://ftp.gnu.org/gnu/gmp/gmp-6.3.0.tar.xz a3c2b80201b89e68616f4ad30bc66aee4927c3ce50e33929ca819d5c43538898
COBOL_OPTIONS="--without-db --without-xml2 --without-json --without-curses --disable-shared --enable-static --disable-nls"

if [ ! -f "$N/bin/cobc" ]; then
  echo "Building the COBOL compiler"
  mkdir -p src-native && tar xf gnucobol.tar.xz -C src-native --strip 1
  cd src-native; patch -s -p1 < "$HERE/gnucobol-machine-arithmetic.patch"
  ./configure --prefix="$N" $COBOL_OPTIONS CFLAGS="-O1 -w -fPIC" > configure.txt 2>&1
  { make -C lib -j4 && make -C libcob -j4 && make -C cobc -j4 cobc; make -C libcob install; make -C config install; } > make.txt 2>&1
  cp cobc/cobc "$N/bin/cobc"; cd ..
fi
if [ ! -d emsdk ]; then
  echo "Fetching Emscripten"
  mkdir emsdk && curl -sfL https://github.com/emscripten-core/emsdk/archive/refs/heads/main.tar.gz | tar xz -C emsdk --strip 1
  (cd emsdk && ./emsdk install 7.0.5 && ./emsdk activate 7.0.5) > emsdk.txt 2>&1
fi
set +u; . emsdk/emsdk_env.sh 2> /dev/null; set -u
if [ ! -f "$T/lib/libgmp.a" ]; then
  echo "Building GMP for WebAssembly"
  mkdir -p src-gmp && tar xf gmp.tar.xz -C src-gmp --strip 1; cd src-gmp
  { CC_FOR_BUILD=gcc emconfigure ./configure --host=none --disable-assembly --enable-static --disable-shared --prefix="$T" CFLAGS=-O2
    emmake make -j4; emmake make install; } > make.txt 2>&1; cd ..
fi
L=$W/src-wasm/libcob/.libs/libcob.a
if [ ! -f "$L" ]; then
  echo "Building the COBOL runtime library for WebAssembly"
  mkdir -p src-wasm && tar xf gnucobol.tar.xz -C src-wasm --strip 1; cd src-wasm
  { emconfigure ./configure --host=wasm32-unknown-emscripten --prefix="$T" $COBOL_OPTIONS CPPFLAGS="-I$T/include" LDFLAGS="-L$T/lib" CFLAGS="-O2 -w"
    emmake make -C lib -j4; emmake make -C libcob -j4 libcob.la; } > make.txt 2>&1; cd ..
fi

echo "COBOL to C"
mkdir -p out; cd "$HERE"
for p in RAVEN DARKROOM; do "$N/bin/cobc" -C -O2 -fmachine-arithmetic -fperform-functions -o "$W/out/$p.c" $p.cob; done
"$N/bin/cobc" -x -C -O2 -fstatic-call -o "$W/out/PICTURE.c" PICTURE.cob

echo "C to WebAssembly"
cd "$W/out"
wasm() {   # program, memory in MB
  emcc -w -O3 --profiling-funcs -fno-math-errno -I../src-wasm -I../src-wasm/libcob -I"$T/include" -I. -o $1.js $1.c "$L" "$T/lib/libgmp.a" \
    -sMODULARIZE -sEXPORT_NAME=make$1 -sENVIRONMENT=web,worker,node -sALLOW_MEMORY_GROWTH -sINITIAL_MEMORY=$2MB \
    -sEXPORTED_FUNCTIONS=_$1,_cob_init,_malloc -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP32,HEAPF32,HEAPU32
}
wasm RAVEN 160 & a=$!; wasm DARKROOM 80 & b=$!; wait $a; wait $b
"$W/emsdk/upstream/bin/wasm-dis" RAVEN.wasm -o RAVEN.wat
python3 "$HERE/make_page.py" "$W/out" "$BUILD"

echo "C to a command-line program"
for p in RAVEN DARKROOM PICTURE; do gcc -w -O3 -fcommon -fno-math-errno -I"$N/include" -c -o $p.o $p.c; done
# Both programs use the same names for their private data; hide them from each other
for p in RAVEN DARKROOM; do objcopy --keep-global-symbol=$p $p.o; done
gcc -o "$W/raven" RAVEN.o DARKROOM.o PICTURE.o "$N/lib/libcob.a" -lgmp -lm
echo "$W/raven: try  work/raven 960 600 6 raven.bmp"
