// Kernels for metal_bench.swift. job.js carries the same kernels in WGSL, one for one, so a number
// from either side can be laid against the other. Buffer 0 is always the parameter block.
// test/shim checks this file's syntax and semantics on a CPU: see test/check.sh.
#include <metal_stdlib>
using namespace metal;

struct P { uint n; uint row; uint k; uint cols; float a; float b; uint pad0; uint pad1; };

static inline uint hash32(uint i) { uint h = i * 2654435761u; h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; return h; }
static inline float unit(uint i) { return float(hash32(i) & 0xFFFFu) / 65536.0f - 0.5f; }

// One thread, one add: the smallest dispatch there is. d[0] counts the dispatches that ran.
kernel void tiny(constant P &p [[buffer(0)]], device float *d [[buffer(1)]], uint3 g [[thread_position_in_grid]]) {
    if (g.x == 0u && g.y == 0u) { d[0] = d[0] + p.a; }
}

#define FILL(NAME, FT) \
kernel void NAME(constant P &p [[buffer(0)]], device FT *d [[buffer(1)]], uint3 g [[thread_position_in_grid]]) { \
    uint i = g.y * p.row + g.x; \
    if (i < p.n) { d[i] = FT(unit(i)); } \
}
FILL(fill_f32, float)
FILL(fill_f16, half)

// Bandwidth: 8 bytes moved per element.
kernel void copy_f32(constant P &p [[buffer(0)]], const device float *s [[buffer(1)]], device float *d [[buffer(2)]],
                     uint3 g [[thread_position_in_grid]]) {
    uint i = g.y * p.row + g.x;
    if (i < p.n) { d[i] = s[i]; }
}

// Bandwidth: 12 bytes moved per element (STREAM triad).
kernel void triad_f32(constant P &p [[buffer(0)]], const device float *s1 [[buffer(1)]], const device float *s2 [[buffer(2)]],
                      device float *d [[buffer(3)]], uint3 g [[thread_position_in_grid]]) {
    uint i = g.y * p.row + g.x;
    if (i < p.n) { d[i] = s1[i] + p.a * s2[i]; }
}

// Arithmetic: p.k multiply-adds per thread and one store. No memory traffic inside the loop.
#define ALU(NAME, FT) \
kernel void NAME(constant P &p [[buffer(0)]], device float *d [[buffer(1)]], uint3 g [[thread_position_in_grid]]) { \
    uint i = g.y * p.row + g.x; \
    if (i >= p.n) { return; } \
    FT x = FT(float(i & 1023u) / 1024.0f); \
    FT a = FT(p.a); \
    FT b = FT(p.b); \
    for (uint j = 0u; j < p.k; j++) { x = x * a + b; } \
    d[i] = float(x); \
}
ALU(alu_f32, float)
ALU(alu_f16, half)

kernel void alu_u32(constant P &p [[buffer(0)]], device uint *d [[buffer(1)]], uint3 g [[thread_position_in_grid]]) {
    uint i = g.y * p.row + g.x;
    if (i >= p.n) { return; }
    uint x = i;
    for (uint j = 0u; j < p.k; j++) { x = x * 1664525u + 1013904223u; }
    d[i] = x;
}

// y = W x for T token columns at once. One thread per row of W (p.n rows, p.cols columns); the row
// is read once and feeds all T sums, which is why a wider verify costs less than T single ones.
// x holds T columns of p.cols values, y holds T columns of p.n values.
#define MATVEC(NAME, FT, T) \
kernel void NAME(constant P &p [[buffer(0)]], const device FT *w [[buffer(1)]], const device FT *x [[buffer(2)]], \
                 device float *y [[buffer(3)]], uint3 g [[thread_position_in_grid]]) { \
    uint r = g.y * p.row + g.x; \
    if (r >= p.n) { return; } \
    float acc[T]; \
    for (uint t = 0u; t < uint(T); t++) { acc[t] = 0.0f; } \
    uint base = r * p.cols; \
    for (uint c = 0u; c < p.cols; c++) { \
        float wv = float(w[base + c]); \
        for (uint t = 0u; t < uint(T); t++) { acc[t] += wv * float(x[t * p.cols + c]); } \
    } \
    for (uint t = 0u; t < uint(T); t++) { y[t * p.n + r] = acc[t]; } \
}
MATVEC(matvec_f32_1, float, 1) MATVEC(matvec_f32_2, float, 2) MATVEC(matvec_f32_3, float, 3) MATVEC(matvec_f32_4, float, 4)
MATVEC(matvec_f32_5, float, 5) MATVEC(matvec_f32_6, float, 6) MATVEC(matvec_f32_7, float, 7) MATVEC(matvec_f32_8, float, 8)
MATVEC(matvec_f16_1, half, 1) MATVEC(matvec_f16_2, half, 2) MATVEC(matvec_f16_3, half, 3) MATVEC(matvec_f16_4, half, 4)
MATVEC(matvec_f16_5, half, 5) MATVEC(matvec_f16_6, half, 6) MATVEC(matvec_f16_7, half, 7) MATVEC(matvec_f16_8, half, 8)
