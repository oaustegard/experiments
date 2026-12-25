// Scores every query against every vector with the SAQ authors' own quantizer and estimator (github.com/howarlii/SAQ, 2163ebc),
// and writes each query's best 200. Input files are written by saq_bench.py.
//   driver DIR ip|l2 float|byte|time B [B ...]
// "byte" rounds what the estimate needs besides the codes to 8 bits each, as pca-trellis-codec does with its own two numbers:
// one scale factor per coded segment (log scale) and, for l2, the squared distance to the centroid.
// "time" times the authors' own top-10 search with one thread instead.
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <fstream>
#include <string>
#include <thread>
#include <vector>

#include "index/ivf.hpp"
#include "quantization/saq_estimator.hpp"

using namespace saqlib;

static FloatRowMat read_mat(const std::string &p) {
    std::ifstream f(p, std::ios::binary);
    int64_t s[2];
    f.read((char *)s, 16);
    FloatRowMat m(s[0], s[1]);
    f.read((char *)m.data(), s[0] * s[1] * 4);
    CHECK(f) << p;
    return m;
}

int main(int argc, char **argv) {
    std::string dir = argv[1];
    bool ip = std::string(argv[2]) == "ip", byte = std::string(argv[3]) == "byte";
    FloatRowMat X = read_mat(dir + "/x.bin"), Q = read_mat(dir + "/q.bin"), C = read_mat(dir + "/c.bin");
    FloatRowMat V = read_mat(dir + "/v.bin"), A = read_mat(dir + "/a.bin");
    std::vector<PID> cid(X.rows());
    for (int i = 0; i < X.rows(); ++i) cid[i] = (PID)A(i, 0);
    const size_t K = C.rows(), top = 200;
    for (int a = 4; a < argc; ++a) {
        srand(1);
        QuantizeConfig cfg;
        cfg.avg_bits = std::stof(argv[a]);
        IVF ivf(X.rows(), X.cols(), K, cfg);
        ivf.set_variance(V.row(0));
        auto t0 = std::chrono::steady_clock::now();
        ivf.construct(X, C, cid.data(), 4);
        double enc = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
        auto &plan = ivf.get_saq_data()->quant_plan;
        size_t bits = 0, dims = 0, segs = 0;
        std::string ps;
        for (size_t s = 0; s < plan.size(); ++s) {
            size_t d = plan[s].first, b = plan[s].second;
            bits += d * b;
            if (b) dims += d, ++segs;
            ps += (s ? "," : "") + std::to_string(d) + "x" + std::to_string(b);
            if (!b || !byte) continue;
            float lo = 1e30, hi = 0;
            for (auto &cl : ivf.get_pclusters())
                for (size_t i = 0; i < cl.num_vec_; ++i) {
                    float r = cl.get_segment(s).long_factor(i).rescale;
                    if (r > 0) lo = std::min(lo, r), hi = std::max(hi, r);
                }
            float step = std::log(hi / lo) / 255;
            for (auto &cl : ivf.get_pclusters())
                for (size_t i = 0; i < cl.num_vec_; ++i) {
                    float &r = cl.get_segment(s).long_factor(i).rescale;
                    if (r > 0 && step > 0) r = lo * std::exp(step * std::round(std::log(r / lo) / step));
                }
        }
        if (byte && !ip) {   // the estimate uses only the sum of the segments' squared lengths, so one number per vector is enough
            auto length = [](auto &cl, size_t s, size_t i) -> float & { return cl.get_segment(s).factor_o_l2norm(i / KFastScanSize)[i % KFastScanSize]; };
            double lo = 1e30, hi = 0;
            std::vector<std::vector<double>> sum;
            for (auto &cl : ivf.get_pclusters()) {
                auto &v = sum.emplace_back(cl.num_vec_, 0.0);
                for (size_t i = 0; i < cl.num_vec_; ++i) {
                    for (size_t s = 0; s < plan.size(); ++s) v[i] += std::pow(length(cl, s, i), 2);
                    lo = std::min(lo, v[i]), hi = std::max(hi, v[i]);
                }
            }
            double step = (hi - lo) / 255;
            for (size_t c = 0; c < sum.size(); ++c)
                for (size_t i = 0; i < sum[c].size(); ++i) {
                    float &r = length(ivf.get_pclusters()[c], 0, i);
                    r = std::sqrt(std::max(0.0, r * r + lo + step * std::round((sum[c][i] - lo) / step) - sum[c][i]));
                }
        }
        SearcherConfig sc;
        if (getenv("SAQ_VARS")) sc.searcher_vars_bound_m = std::stof(getenv("SAQ_VARS"));   // pruning width, 4 by default
        sc.dist_type = ip ? DistType::IP : DistType::L2Sqr;
        if (std::string(argv[3]) == "time") {
            std::vector<double> ms;
            std::vector<PID> best(10);
            for (int rep = 0; rep < 6; ++rep) {   // the first pass warms up
                auto t1 = std::chrono::steady_clock::now();
                for (int q = 0; q < 50; ++q) ivf.search(Q.row(q), 10, K, sc, best.data());
                ms.push_back(std::chrono::duration<double>(std::chrono::steady_clock::now() - t1).count() / 50 * 1000);
            }
            std::vector<PID> all(Q.rows() * 10);   // what this search returns, to measure its recall
            for (int q = 0; q < Q.rows(); ++q) ivf.search(Q.row(q), 10, K, sc, all.data() + q * 10);
            std::ofstream(dir + "/time_" + argv[a] + ".ids", std::ios::binary).write((char *)all.data(), all.size() * 4);
            printf("TIME %s %zu %zu %.3f %.2f %s\n", argv[a], bits, segs, *std::min_element(ms.begin() + 1, ms.end()), enc, ps.c_str());
            fflush(stdout);
            continue;
        }
        std::vector<int32_t> ids(Q.rows() * top);
        std::vector<float> sco(Q.rows() * top);
        std::vector<std::thread> th;
        for (int t = 0; t < 4; ++t)
            th.emplace_back([&, t] {
                for (int q = t; q < Q.rows(); q += 4) {
                    std::vector<std::pair<PID, float>> L;
                    L.reserve(X.rows());
                    ivf.estimate(Q.row(q), K, sc, L);
                    if (!ip)
                        for (auto &e : L) e.second = -e.second;
                    std::partial_sort(L.begin(), L.begin() + top, L.end(), [](auto &u, auto &v) { return u.second > v.second; });
                    for (size_t j = 0; j < top; ++j) ids[q * top + j] = L[j].first, sco[q * top + j] = L[j].second;
                }
            });
        for (auto &t : th) t.join();
        std::string base = dir + "/out_" + argv[2] + "_" + argv[3] + "_" + argv[a];
        std::ofstream(base + ".ids", std::ios::binary).write((char *)ids.data(), ids.size() * 4);
        std::ofstream(base + ".sco", std::ios::binary).write((char *)sco.data(), sco.size() * 4);
        printf("OUT %s %zu %zu %zu %.2f %s\n", argv[a], bits, dims, segs, enc, ps.c_str());
        fflush(stdout);
    }
}
