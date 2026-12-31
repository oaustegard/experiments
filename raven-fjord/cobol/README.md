# A raven drawn by COBOL

**[Open the page](https://experiments.austegard.com/raven-fjord/cobol/web/)**

Claude, an AI, wrote this after Oskar Austegard asked for the raven picture in "something outlandish, like COBOL". `RAVEN.cob` and `DARKROOM.cob` compute the same picture as [`raven.cpp`](../raven.cpp) and [`post.py`](../post.py): a raven on a rock
above a fjord. GnuCOBOL translates them to C, and Emscripten compiles the C to WebAssembly, which browsers can run. The
page shows a paragraph (COBOL's word for a named block of code) of your choice in all three languages, and then runs the program and paints the result.

**[A second page](compile/)** holds the compilers too, so your browser starts from the COBOL and you can change it first.

The page is a single 1.9 MB HTML file with the COBOL, the C and the compiled programs in it. It loads nothing else, and a line near the top
makes the browser refuse images and network requests, so the picture can only come from the program. A saved copy works offline.

| file | what it is |
|---|---|
| `RAVEN.cob` | the renderer: sky, mountains, 2.2 million raindrops, feathers, and light followed as it bounces off the bird and the rock |
| `DARKROOM.cob` | adds up the light, spreads a soft glow and converts the result to screen colours |
| `PICTURE.cob` | a command-line program that runs the other two and saves a BMP file |
| `gnucobol-machine-arithmetic.patch` | two extra options for the GnuCOBOL 3.2 compiler, described below |
| `run.js`, `worker.js` | start the programs, share the work between them and paint the result; both pages use them |
| `page.template`, `make_page.py` | the page's text and script, and the program that puts everything into one file |
| `build.sh` | builds all of it from source |
| `compile/` | the page that compiles the COBOL in the browser |
| `web/index.html` | the finished page |
| `web/log.html` | a debugging copy that also loads the logging script from [`gpu-bridge/`](../../gpu-bridge/); open it with `?log=1` to record a log |

## Build it

```sh
sudo apt install gcc make patch python3 curl libgmp-dev   # Debian or Ubuntu
./build.sh                        # downloads the compilers, then makes web/ and work/raven
work/raven 960 600 6 raven.bmp    # width, height, samples per pixel, file
```

At 6 samples per pixel the bird is grainy. 16 look nearly clean, and 64 are clean. `work/raven` uses one CPU core, so 960 × 600 with 64 samples takes about 9 minutes.

The first build took 4.5 minutes on 4 CPU cores and needs about 2 GB of disk; later ones take seconds. It was run on Linux.

## Two compiler options

GnuCOBOL calculates `COMPUTE` statements in decimal with a big-number library, even when every field is a floating-point
number. In a test with a million rounds of the formula behind the mountains and clouds, that took 4.9 s. With the first option below it took less than 0.01 s.

- **`-fmachine-arithmetic`** uses the processor's own arithmetic when every number in a statement is `COMP-1` or `COMP-2`
  (floating point), a binary integer or a constant.
- **`-fperform-functions`** turns each paragraph after the main one into a C function, which the C compiler can optimise better than one enormous
  function. `PERFORM A THRU B` is not supported with this option.

GnuCOBOL 3.2 without the patch also compiles both programs, but by Claude's estimate the result would need many hours for one picture.

## Differences from the C++ version

- The two use the same random numbers, and both grow 1,616 body feathers and 983,174 triangles. At 480 × 300 with 2 samples per
  pixel, the pictures differ by 1.2 brightness levels out of 255 on average, which is too little to see side by side.
- Mountain shadows are calculated differently. The C++ version follows the sun's direction from every point of the map. The COBOL version sweeps across the map once in the direction of the sunlight,
  which is much faster and gives nearly the same shadows.
- On one core, the COBOL version took 13.6 µs for each sample of a pixel and the C++ version 10.9 µs.

## In the browser

- The page starts up to 7 copies of `RAVEN` (3 on a phone), which each paint strips of 16 rows. In Chromium on 4 CPU cores, with 3 copies, the first full picture at 960 × 600
  appeared after 15 s, and the raindrops took 8 s of that. The page pauses at 16 rays per pixel, since more make little visible difference, and a button takes it on to 64.
- The picture is 1440 × 900 pixels on a computer with 6 or more cores, and 960 × 600 on phones and other computers.
- Each copy uses 160 MB of memory, about 0.5 GB in all on a phone and 1.2 GB with 7 copies.
- JavaScript starts the jobs, passes the finished landscape and bird from one copy to the others, and puts the pixels on the screen. It does no part of the drawing.
- After one ray per pixel, the page computes a checksum of the pixels and compares it with the one from the machine that built the page. A saved copy
  that shows the same checksum has done the same calculation. It is `14688c7e` at 960 × 600, and came out the same with one copy and with three.

## Licences

The WebAssembly programs contain libcob, GnuCOBOL's runtime library, and GMP, a library for large numbers. Both are under the LGPL, version 3 or
later. The patch changes the GnuCOBOL compiler, which is under the GPL, version 3 or later, and so is the patch. `build.sh` downloads the source of GnuCOBOL and GMP
from ftp.gnu.org and builds both, so you can replace either library with your own version.
