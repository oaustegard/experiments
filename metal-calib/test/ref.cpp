// Runs the kernels of kernels.metal on a CPU, one call per thread of the grid, at the sizes given,
// and prints the same check values job.js and metal_bench.swift report. test/check.sh compares.
//   ref <megabytes,comma> <aluN> <aluK> <mvRows> <mvCols>
#include "../kernels.metal"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

struct Grid { uint gx, gy, wg, row; };
static Grid grid(size_t n, uint wg = 64) {
    size_t groups = (n + wg - 1) / wg, gx = groups < 32768 ? groups : 32768;
    return { uint(gx), uint((groups + gx - 1) / gx), wg, uint(gx * wg) };
}
template <class F> static void each(Grid g, F f) {
    for (uint y = 0; y < g.gy; y++) for (uint x = 0; x < g.gx * g.wg; x++) f(uint3{ x, y, 0 });
}
static P params(size_t n, uint row, uint k = 0, uint cols = 0, float a = 0, float b = 0) { return P{ uint(n), row, k, cols, a, b, 0, 0 }; }

int main(int argc, char **argv) {
    if (argc != 6) { fprintf(stderr, "usage: ref megabytes aluN aluK mvRows mvCols\n"); return 2; }
    std::vector<size_t> mbs;
    for (char *t = strtok(argv[1], ","); t; t = strtok(nullptr, ",")) mbs.push_back(atol(t));
    size_t aluN = atol(argv[2]), aluK = atol(argv[3]), rows = atol(argv[4]), cols = atol(argv[5]);
    printf("{\"bandwidth\": [");
    bool first = true;
    for (size_t mb : mbs) {
        size_t n = mb * (1 << 20) / 4;
        std::vector<float> s1(n), s2(n), d(n);
        Grid g = grid(n);
        P p = params(n, g.row, 0, 0, 3);
        each(g, [&](uint3 t) { fill_f32(p, s1.data(), t); fill_f32(p, s2.data(), t); });
        each(g, [&](uint3 t) { copy_f32(p, s1.data(), d.data(), t); });
        printf("%s{\"kernel\": \"copy_f32\", \"mb_per_buffer\": %zu, \"check\": [%.9g, %.9g, %.9g]}", first ? "" : ", ", mb, d[0], d[1], d[n - 1]);
        each(g, [&](uint3 t) { triad_f32(p, s1.data(), s2.data(), d.data(), t); });
        printf(", {\"kernel\": \"triad_f32\", \"mb_per_buffer\": %zu, \"check\": [%.9g, %.9g, %.9g]}", mb, d[0], d[1], d[n - 1]);
        first = false;
    }
    printf("], \"alu\": [");
    {
        std::vector<float> d(aluN); std::vector<uint> u(aluN);
        Grid g = grid(aluN);
        P p = params(aluN, g.row, uint(aluK), 0, 0.999f, 0.001f);
        each(g, [&](uint3 t) { alu_f32(p, d.data(), t); });
        printf("{\"kernel\": \"alu_f32\", \"check\": [%.9g, %.9g, %.9g]}", d[1], d[2], d[aluN - 1]);
        each(g, [&](uint3 t) { alu_f16(p, d.data(), t); });
        printf(", {\"kernel\": \"alu_f16\", \"check\": [%.9g, %.9g, %.9g]}", d[1], d[2], d[aluN - 1]);
        each(g, [&](uint3 t) { alu_u32(p, u.data(), t); });
        printf(", {\"kernel\": \"alu_u32\", \"check\": [%u, %u, %u]}", u[1], u[2], u[aluN - 1]);
    }
    printf("], \"matvec\": [");
    {
        typedef void (*F32)(const P &, const float *, const float *, float *, uint3);
        typedef void (*F16)(const P &, const half *, const half *, float *, uint3);
        F32 k32[8] = { matvec_f32_1, matvec_f32_2, matvec_f32_3, matvec_f32_4, matvec_f32_5, matvec_f32_6, matvec_f32_7, matvec_f32_8 };
        F16 k16[8] = { matvec_f16_1, matvec_f16_2, matvec_f16_3, matvec_f16_4, matvec_f16_5, matvec_f16_6, matvec_f16_7, matvec_f16_8 };
        std::vector<float> w32(rows * cols), x32(cols * 8), y(rows * 8);
        std::vector<half> w16(rows * cols), x16(cols * 8);
        Grid gw = grid(rows * cols), gx = grid(cols * 8), g = grid(rows);
        P pw = params(rows * cols, gw.row), px = params(cols * 8, gx.row), p = params(rows, g.row, 0, uint(cols));
        each(gw, [&](uint3 t) { fill_f32(pw, w32.data(), t); fill_f16(pw, w16.data(), t); });
        each(gx, [&](uint3 t) { fill_f32(px, x32.data(), t); fill_f16(px, x16.data(), t); });
        for (int f = 0; f < 2; f++) for (int T = 1; T <= 8; T++) {
            each(g, [&](uint3 t) { if (f == 0) k32[T - 1](p, w32.data(), x32.data(), y.data(), t); else k16[T - 1](p, w16.data(), x16.data(), y.data(), t); });
            printf("%s{\"type\": \"%s\", \"width\": %d, \"check\": [%.9g, %.9g, %.9g]}", f + T == 1 ? "" : ", ", f ? "f16" : "f32", T, y[0], y[rows - 1], y[(T - 1) * rows]);
        }
    }
    printf("]}\n");
    return 0;
}
