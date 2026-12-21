#!/usr/bin/env bash
# Build what build_wasm.py needs: a wasm32 libgmp and GnuCOBOL 3.1.2's runtime sources
# with a config.h for wasm32. Tested on Ubuntu 24.04 as root.
#
# usage: build_deps.sh DEPS_DIR
set -euo pipefail

DEPS=$(realpath -m "${1:?usage: build_deps.sh DEPS_DIR}")
GNUCOBOL=gnucobol3=3.1.2-5.1ubuntu1
mkdir -p "$DEPS/dl" "$DEPS/config" "$DEPS/build-gmp" "$DEPS/build-cob" "$DEPS/prefix"

if ! grep -rqs '^Types:.*deb-src' /etc/apt/sources.list.d/; then
  printf 'Types: deb-src\nURIs: http://archive.ubuntu.com/ubuntu/\nSuites: noble noble-updates\nComponents: main universe\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n' \
    > /etc/apt/sources.list.d/deb-src.sources
fi
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends emscripten gnucobol3
(cd "$DEPS/dl" && apt-get source -qq "$GNUCOBOL" gmp)

GMP_SRC=$(echo "$DEPS"/dl/gmp-*+dfsg)
COB_SRC="$DEPS/dl/gnucobol3-3.1.2"

# The dfsg tarball leaves out doc/, but configure still expects its Makefile.in.
if [ ! -f "$GMP_SRC/doc/Makefile.in" ]; then
  mkdir -p "$GMP_SRC/doc"
  printf '%s:\n' all install check clean distclean maintainer-clean installdirs info dvi html pdf ps \
    mostlyclean install-data install-exec uninstall tags ctags distdir > "$GMP_SRC/doc/Makefile.in"
fi
(
  cd "$DEPS/build-gmp"
  emconfigure "$GMP_SRC/configure" --host=none --disable-assembly --disable-shared --enable-static \
    --prefix="$DEPS/prefix" CC_FOR_BUILD=gcc CFLAGS=-O2
  emmake make -j"$(nproc)"
  emmake make install
)

# Only config.h is taken from this configure run; build_wasm.py compiles libcob itself.
(
  cd "$DEPS/build-cob"
  emconfigure "$COB_SRC/configure" --host=wasm32-unknown-emscripten --disable-shared --enable-static \
    --without-db --without-curses --without-xml2 --without-json --disable-nls \
    --disable-dependency-tracking --prefix="$DEPS/prefix" CPPFLAGS="-I$DEPS/prefix/include" \
    LDFLAGS="-L$DEPS/prefix/lib" CFLAGS=-O2
)
# When cross-compiling, configure cannot run its two tests of the size of long and writes the
# unexpanded shell variables into config.h. A defined COB_LI_IS_LL makes libcob treat the 32-bit
# long of wasm32 as 64 bits, which silently truncates numbers.
sed -e 's|^#define COB_LI_IS_LL \$COB_LI_IS_LL$|/* COB_LI_IS_LL: undefined, long is 32 bits on wasm32 */|' \
    -e 's|^#define COB_32_BIT_LONG \$COB_32_BIT_LONG$|#define COB_32_BIT_LONG 1|' \
  "$DEPS/build-cob/config.h" > "$DEPS/config/config.h"
if grep -q '^#define [A-Za-z0-9_]* \$' "$DEPS/config/config.h"; then
  echo "config.h still has an unexpanded value" >&2
  exit 1
fi

ln -sfn "$COB_SRC" "$DEPS/gnucobol"
echo "deps ready in $DEPS"
