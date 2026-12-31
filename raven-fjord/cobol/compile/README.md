# Compile a COBOL raven in your browser

**[Open the page](https://experiments.austegard.com/raven-fjord/cobol/compile/web/)**

The [first COBOL page](../) runs a raven that was compiled beforehand. This one starts from the COBOL. It holds `RAVEN.cob`,
`DARKROOM.cob` and both compilers in one 20 MB HTML file. You can edit the COBOL, and then your browser turns it into C, turns the C
into WebAssembly, and runs the result. The page blocks images and network requests, and a saved copy works offline.

## Results

Measured in Chromium with 4 processor cores and the network off:

| step | time |
|---|---|
| unpack both compilers | 1.7 to 1.9 s, the first time only |
| COBOL to C, with GnuCOBOL's `cobc` | 0.2 s for 3,464 lines |
| C to WebAssembly, with Clang at `-O2` | 4.5 s for 9,798 lines |
| link with the COBOL runtime library, with `wasm-ld` | 0.1 s |
| **all of it, for both programs at once** | **6.7 s** |

- The unchanged program draws the same pixels as the one compiled beforehand: the fingerprint of the first pass is `14688c7e` on both pages.
- It also paints as fast: 0.88 s against 0.89 s for a 240 × 150 test picture on one core.
- The browser used up to 0.9 GB of memory. The page has not been tested on a phone.

## How it fits in a page

- **GnuCOBOL's compiler** is a C program, so Emscripten can compile it. As WebAssembly it is 1.2 MB.
- **Clang and its linker** are [YoWASP's build](https://github.com/YoWASP/clang), one 74 MB WebAssembly file. XZ packs it to 13.9 MB (gzip: 22.5 MB). The page unpacks it with
  [xzwasm](https://github.com/SteveSanderson/xzwasm), and the browser compiles it while it is unpacking.
- **The C headers and the runtime library** are cut down to the 260 kB of headers and the library parts that the two programs use. The library was compiled beforehand.

## What had to change

- GnuCOBOL writes cautious C for processors that it does not know, and [the option for fast arithmetic](../gnucobol-machine-arithmetic.patch) did not work with that C.
  WebAssembly allows memory access at any address, so the patch now adds it to GnuCOBOL's list of such processors.
- Clang seemed to hang. YoWASP's file system copied the whole file each time the compiler wrote a piece of it, and these programs give files of 74 and 126 MB in thousands of pieces,
  because they spell out COBOL's empty tables as zeros. `make_page.py` replaces that function with one that lets the file grow in place.
- The compiler from the first page runs on a 64-bit computer and leaves 8 bytes for each address in COBOL. This one leaves 4. `POINTER` in each page says which.

## Files

| file | what it is |
|---|---|
| `page.template` | the page's text and script |
| `compiler.js` | unpacks the compilers and runs them, in a worker |
| `../run.js`, `../worker.js` | run the finished programs and paint; shared with the first page |
| `build.sh`, `make_page.py`, `cobc_node.cjs` | build the page; run `../build.sh` first |
| `web/index.html` | the finished page |
| `web/log.html` | loads the page with the logging script from [`gpu-bridge/`](../../../gpu-bridge/) |

## Licenses

The page contains GnuCOBOL's compiler (GPL 3 or later), its runtime library libcob and GMP (LGPL 3 or later), Clang and LLD (Apache 2.0 with LLVM
exceptions, YoWASP's build and loader under ISC), parts of Emscripten's C library (MIT) and xzwasm (MIT, with public-domain code). `../build.sh` and `build.sh` show
where each comes from and at which version, and the changes to GnuCOBOL are in `../gnucobol-machine-arithmetic.patch`.
