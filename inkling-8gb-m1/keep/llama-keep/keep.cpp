// llama-keep: KEEP (arXiv 2611.36547) for Inkling 2 Mini in llama.cpp.
// Dense prefill while counting each layer's expert selections; then score = r_prefill @ T[layer],
// keep the top-K experts, and mask the rest by lowering the layer's routing bias (blk.N.exp_probs_b,
// used only for expert selection, not for the mixing weights). Decode then costs nothing extra.
//
//   eval: llama-keep -m M.gguf --T keep_T_f32.bin --items items.jsonl [--k 64] [--static s.json]...
//         teacher-forced KL of masked vs dense decode on (prompt, reply) token lists
//   gen:  llama-keep -m M.gguf --T keep_T_f32.bin --prompt-file p.txt [--k 64|0] [-n 256] [--evict none|dontneed|invalidate]
//         [--prefetch none|seq|ahead|both]
//         [--save-prefix C | --load-prefix C [--suffix-mode masked|dense]]
//         greedy generation with the kept set (k=0: dense); prints prefill and decode speed
#pragma GCC diagnostic ignored "-Wdeprecated-declarations"
#include "llama.h"
#include "ggml-backend.h"
#include "llama-model.h"
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <map>
#include <sstream>
#include <string>
#include <vector>
#include <cerrno>
#include <sys/mman.h>
#include <unistd.h>

static int NPHYS = 0, CORE0 = 0, CORE1 = 0;
static bool g_count = false;
static std::vector<std::vector<double>> g_cnt;  // [phys layer][expert]

static int phys(int il) { return il < NPHYS ? il : CORE0 + (il - NPHYS) % (CORE1 - CORE0); }

// expert weight tensors per physical layer; expert e is the slab [data + e*nb[2], +nb[2])
static std::vector<std::vector<ggml_tensor *>> g_ex;
static void collect_experts(llama_model * m) {
    g_ex.assign(NPHYS, {});
    static const char * names[] = { "ffn_gate_up_exps", "ffn_gate_exps", "ffn_up_exps", "ffn_down_exps" };
    for (auto & kv : llama_internal_get_tensor_map(m))
        for (int l = 0; l < NPHYS; ++l)
            for (const char * n : names)
                if (kv.first == "blk." + std::to_string(l) + "." + n + ".weight") g_ex[l].push_back(kv.second);
}
// madvise every host-resident expert tensor of physical layer p (whole pages covering the tensor)
static void advise_layer(int p, int advice) {
    if (p < 0 || p >= (int) g_ex.size()) return;
    const uintptr_t pg = (uintptr_t) getpagesize();
    for (ggml_tensor * t : g_ex[p]) {
        if (!t->buffer || !ggml_backend_buffer_is_host(t->buffer)) continue;
        uintptr_t a0 = (uintptr_t) t->data & ~(pg - 1), a1 = ((uintptr_t) t->data + ggml_nbytes(t) + pg - 1) & ~(pg - 1);
        madvise((void *) a0, a1 - a0, advice);
    }
}

// --prefetch ahead: during prefill, when layer p's routing is known (its topk node), ask the VM to read
// the next layer's experts while p's expert matmuls run. After the last core layer the next layer is
// either the first core layer (another loop pass) or the first layer after the core, so warm both.
static bool g_ahead = false;
static void prefetch_after(int p) {
    advise_layer(p + 1, MADV_WILLNEED);
    if (p + 1 == CORE1) advise_layer(CORE0, MADV_WILLNEED);
}

static bool cb(ggml_tensor * t, bool ask, void *) {
    const bool want = (g_count || g_ahead) && strncmp(t->name, "ffn_moe_topk-", 13) == 0;
    if (ask) return want;
    if (!want) return true;
    const int pl = phys(atoi(t->name + 13));
    if (g_ahead) prefetch_after(pl);
    if (!g_count) return true;
    const ggml_tensor * src = t->view_src ? t->view_src : t;
    std::vector<uint8_t> buf(ggml_nbytes(src));
    ggml_backend_tensor_get(src, buf.data(), 0, buf.size());
    const size_t base = t->view_src ? t->view_offs : 0;
    for (int64_t j = 0; j < t->ne[1]; ++j)
        for (int64_t i = 0; i < t->ne[0]; ++i) {
            int32_t id; size_t off = base + i * t->nb[0] + j * t->nb[1];
            if (off + 4 > buf.size()) continue;
            memcpy(&id, buf.data() + off, 4);
            if (id >= 0 && id < (int) g_cnt[pl].size()) g_cnt[pl][id] += 1;
        }
    return true;
}

struct Args {
    std::string model, T, items, prompt_file, mode = "eval", evict = "none", prefetch = "none", save_prefix, load_prefix, suffix_mode = "masked";
    std::vector<std::string> statics;
    int k = 64, n_gen = 256, ngl = 0, threads = 4, n_ctx = 4096, max_items = 1000;
};

static std::vector<int> parse_ints(const std::string & s) {  // first JSON-ish int list after a key
    std::vector<int> v; long x = 0; bool in = false, neg = false;
    for (char c : s) {
        if (c >= '0' && c <= '9') { x = x * 10 + (c - '0'); in = true; }
        else { if (in) v.push_back(neg ? -x : x); x = 0; in = false; neg = (c == '-'); }
    }
    if (in) v.push_back(x);
    return v;
}

static std::vector<std::vector<int>> load_set(const std::string & path, int nl) {  // {"0":[ids],...}
    std::ifstream f(path); std::stringstream ss; ss << f.rdbuf(); std::string s = ss.str();
    std::vector<std::vector<int>> out(nl);
    size_t p = 0;
    while ((p = s.find('"', p)) != std::string::npos) {
        size_t q = s.find('"', p + 1); int li = atoi(s.substr(p + 1, q - p - 1).c_str());
        size_t a = s.find('[', q), b = s.find(']', a);
        if (li >= 0 && li < nl) out[li] = parse_ints(s.substr(a, b - a + 1));
        p = b;
    }
    return out;
}

struct Keeper {
    llama_model * model; int NE;
    std::vector<ggml_tensor *> bias; std::vector<std::vector<float>> orig;
    std::vector<float> T;
    void init(llama_model * m, const std::string & Tpath) {
        model = m;
        bias.assign(NPHYS, nullptr);
        for (auto & kv : llama_internal_get_tensor_map(m))
            for (int l = 0; l < NPHYS; ++l)
                if (kv.first == "blk." + std::to_string(l) + ".exp_probs_b.bias") bias[l] = kv.second;
        NE = (int) bias[0]->ne[0];
        for (int l = 0; l < NPHYS; ++l) {
            GGML_ASSERT(bias[l] && bias[l]->type == GGML_TYPE_F32 && bias[l]->ne[0] == NE);
            orig.emplace_back(NE); ggml_backend_tensor_get(bias[l], orig.back().data(), 0, NE * 4);
            // On CPU the weights are a read-only mmap of the GGUF (PROT_READ), so writing the bias in
            // place faults. Move each host-resident bias into its own writable CPU buffer.
            if (ggml_backend_buffer_is_host(bias[l]->buffer)) {
                size_t nb = ggml_nbytes(bias[l]);
                void * mem = aligned_alloc(64, (nb + 63) / 64 * 64); memcpy(mem, orig.back().data(), nb);
                bias[l]->buffer = ggml_backend_cpu_buffer_from_ptr(mem, nb);
                ggml_backend_buffer_set_usage(bias[l]->buffer, GGML_BACKEND_BUFFER_USAGE_WEIGHTS);
                bias[l]->data = mem;
            }
        }
        if (!Tpath.empty()) {
            std::ifstream f(Tpath, std::ios::binary); T.resize((size_t) NPHYS * NE * NE);
            f.read((char *) T.data(), T.size() * 4); GGML_ASSERT(f.gcount() == (std::streamsize)(T.size() * 4));
        }
        g_cnt.assign(NPHYS, std::vector<double>(NE, 0.0));
    }
    void reset_counts() { for (auto & v : g_cnt) std::fill(v.begin(), v.end(), 0.0); }
    std::vector<std::vector<int>> predict(int k) {
        std::vector<std::vector<int>> keep(NPHYS);
        for (int l = 0; l < NPHYS; ++l) {
            double s = 0; for (double c : g_cnt[l]) s += c;
            std::vector<double> sc(NE, 0.0);
            for (int i = 0; i < NE; ++i) if (g_cnt[l][i] > 0)
                for (int j = 0; j < NE; ++j) sc[j] += g_cnt[l][i] / s * T[((size_t) l * NE + i) * NE + j];
            std::vector<int> idx(NE); for (int i = 0; i < NE; ++i) idx[i] = i;
            std::partial_sort(idx.begin(), idx.begin() + k, idx.end(), [&](int a, int b) { return sc[a] > sc[b]; });
            keep[l].assign(idx.begin(), idx.begin() + k);
        }
        return keep;
    }
    void apply(const std::vector<std::vector<int>> & keep) {
        for (int l = 0; l < NPHYS; ++l) {
            std::vector<float> b(NE);
            for (int i = 0; i < NE; ++i) b[i] = orig[l][i] - 1e4f;
            for (int e : keep[l]) b[e] = orig[l][e];
            ggml_backend_tensor_set(bias[l], b.data(), 0, NE * 4);
        }
    }
    void restore() { for (int l = 0; l < NPHYS; ++l) ggml_backend_tensor_set(bias[l], orig[l].data(), 0, NE * 4); }
};

// --evict: after the kept set is chosen, tell the VM which expert pages decode will and will not touch.
// Experts are the outermost dim of the *_exps tensors, so expert e of tensor t is the slab
// [data + e*nb[2], data + (e+1)*nb[2]). Masked slabs get MADV_DONTNEED (only pages wholly inside a
// masked slab, so a page shared with a kept neighbour stays); "invalidate" also msyncs them with
// MS_INVALIDATE. Kept slabs get MADV_WILLNEED so readahead fetches them before decode needs them.
// Only weights living in host memory (the CPU mmap) are touched.
struct Evictor {
    std::vector<std::vector<ggml_tensor *>> ex;
    void init(llama_model * m) { if (g_ex.empty()) collect_experts(m); ex = g_ex; }
    void run(const std::vector<std::vector<int>> & keep, const std::string & mode) {
        if (mode == "none") return;
        const bool inval = mode == "invalidate";
        GGML_ASSERT(mode == "dontneed" || inval);
        const uintptr_t pg = (uintptr_t) getpagesize();
        size_t dropped = 0, warmed = 0; int fails = 0, err = 0;
        for (int l = 0; l < NPHYS; ++l) {
            for (ggml_tensor * t : ex[l]) {
                if (!t->buffer || !ggml_backend_buffer_is_host(t->buffer)) continue;
                const int ne = (int) t->ne[2]; const size_t sl = t->nb[2];
                std::vector<bool> kept(ne, false); for (int e : keep[l]) kept[e] = true;
                for (int e = 0; e < ne; ++e) {
                    uintptr_t b = (uintptr_t) t->data + (uintptr_t) e * sl, end = b + sl;
                    if (kept[e]) {
                        uintptr_t a0 = b & ~(pg - 1), a1 = (end + pg - 1) & ~(pg - 1);
                        if (madvise((void *) a0, a1 - a0, MADV_WILLNEED)) { ++fails; err = errno; } else warmed += a1 - a0;
                    } else {
                        uintptr_t a0 = (b + pg - 1) & ~(pg - 1), a1 = end & ~(pg - 1);
                        if (a1 <= a0) continue;
                        if (inval && msync((void *) a0, a1 - a0, MS_INVALIDATE)) { ++fails; err = errno; }
                        if (madvise((void *) a0, a1 - a0, MADV_DONTNEED)) { ++fails; err = errno; } else dropped += a1 - a0;
                    }
                }
            }
        }
        fprintf(stderr, "evict %s: dropped %.0f MiB, warmed %.0f MiB, %d failed calls%s%s\n", mode.c_str(),
                dropped / 1048576.0, warmed / 1048576.0, fails, fails ? ", last: " : "", fails ? strerror(err) : "");
    }
};

static int meta_int(llama_model * m, const char * key) {
    char buf[64]; if (llama_model_meta_val_str(m, key, buf, sizeof buf) < 0) { fprintf(stderr, "missing %s\n", key); exit(1); }
    return atoi(buf);
}

// decode toks starting at pos; logits for every token if all_logits
static void decode(llama_context * ctx, const std::vector<int> & toks, int pos, bool all_logits) {
    const int nb = (int) llama_n_batch(ctx);
    for (int s = 0; s < (int) toks.size(); s += nb) {
        int n = std::min(nb, (int) toks.size() - s);
        llama_batch b = llama_batch_init(n, 0, 1);
        for (int i = 0; i < n; ++i) {
            b.token[i] = toks[s + i]; b.pos[i] = pos + s + i; b.n_seq_id[i] = 1; b.seq_id[i][0] = 0;
            b.logits[i] = all_logits || (s + i == (int) toks.size() - 1);
        }
        b.n_tokens = n;
        if (llama_decode(ctx, b) != 0) { fprintf(stderr, "decode failed\n"); exit(1); }
        llama_batch_free(b);
    }
}

static std::vector<float> logsoftmax_rows(llama_context * ctx, int n, int nv) {  // rows of the last decode
    std::vector<float> out((size_t) n * nv);
    for (int r = 0; r < n; ++r) {
        const float * lg = llama_get_logits_ith(ctx, r);
        float mx = *std::max_element(lg, lg + nv); double z = 0;
        for (int i = 0; i < nv; ++i) z += std::exp(lg[i] - mx);
        float lz = mx + (float) std::log(z);
        for (int i = 0; i < nv; ++i) out[(size_t) r * nv + i] = lg[i] - lz;
    }
    return out;
}

int main(int argc, char ** argv) {
    Args a;
    for (int i = 1; i < argc; ++i) {
        std::string s = argv[i]; auto nx = [&]() { return std::string(argv[++i]); };
        if (s == "-m") a.model = nx(); else if (s == "--T") a.T = nx(); else if (s == "--items") a.items = nx();
        else if (s == "--prompt-file") { a.prompt_file = nx(); a.mode = "gen"; }
        else if (s == "--static") a.statics.push_back(nx()); else if (s == "--k") a.k = atoi(argv[++i]);
        else if (s == "-n") a.n_gen = atoi(argv[++i]); else if (s == "-ngl") a.ngl = atoi(argv[++i]);
        else if (s == "-t") a.threads = atoi(argv[++i]); else if (s == "-c") a.n_ctx = atoi(argv[++i]);
        else if (s == "--max-items") a.max_items = atoi(argv[++i]);
        else if (s == "--evict") a.evict = nx();
        else if (s == "--prefetch") a.prefetch = nx();
        else if (s == "--save-prefix") a.save_prefix = nx(); else if (s == "--load-prefix") a.load_prefix = nx();
        else if (s == "--suffix-mode") a.suffix_mode = nx();
        else { fprintf(stderr, "unknown arg %s\n", s.c_str()); return 1; }
    }
    llama_backend_init();
    auto mp = llama_model_default_params(); mp.n_gpu_layers = a.ngl;
    llama_model * model = llama_model_load_from_file(a.model.c_str(), mp);
    if (!model) return 1;
    NPHYS = meta_int(model, "inkling2_loop.block_count");
    CORE0 = meta_int(model, "inkling2_loop.loop.start"); CORE1 = meta_int(model, "inkling2_loop.loop.end");
    fprintf(stderr, "layers %d, loop core [%d,%d)\n", NPHYS, CORE0, CORE1);
    auto cp = llama_context_default_params();
    cp.n_ctx = a.n_ctx; cp.n_batch = 512; cp.n_ubatch = 512; cp.cb_eval = cb; cp.cb_eval_user_data = nullptr;
    cp.n_threads = cp.n_threads_batch = a.threads;
    llama_context * ctx = llama_init_from_model(model, cp);
    Keeper K; K.init(model, a.T);
    const llama_vocab * vocab = llama_model_get_vocab(model);
    const int nv = llama_vocab_n_tokens(vocab);
    using clk = std::chrono::steady_clock;
    auto secs = [](clk::time_point t0) { return std::chrono::duration<double>(clk::now() - t0).count(); };

    if (a.mode == "gen") {
        std::ifstream f(a.prompt_file); std::stringstream ss; ss << f.rdbuf(); std::string text = ss.str();
        std::vector<int> toks(text.size() + 16);
        int n = llama_tokenize(vocab, text.c_str(), (int) text.size(), toks.data(), (int) toks.size(), false, true);
        toks.resize(n);
        // --prefetch: seq = MADV_SEQUENTIAL on all expert tensors during prefill (larger clustered reads);
        // ahead = per-layer MADV_WILLNEED one layer ahead (see prefetch_after); both = the two together.
        GGML_ASSERT(a.prefetch == "none" || a.prefetch == "seq" || a.prefetch == "ahead" || a.prefetch == "both");
        const bool pf_seq = a.prefetch == "seq" || a.prefetch == "both", pf_ahead = a.prefetch == "ahead" || a.prefetch == "both";
        if (pf_seq || pf_ahead) collect_experts(model);
        // Prefix cache. --save-prefix C: prefill --prompt-file with all experts while counting selections,
        // write the context state to C (llama_state_save_file: KV, SWA and recurrent state, tokens) and the
        // per-layer selection counts to C.counts, then exit. --load-prefix C: restore both, then prefill
        // --prompt-file as the suffix at the next position. --suffix-mode masked (default) applies the kept
        // set predicted from the prefix's counts before the suffix prefill, so the suffix reads only kept
        // experts; dense prefills the suffix with all experts and adds its counts before choosing.
        GGML_ASSERT(a.suffix_mode == "masked" || a.suffix_mode == "dense");
        GGML_ASSERT(a.save_prefix.empty() || a.load_prefix.empty());
        const bool saving = !a.save_prefix.empty();
        int pos0 = 0; double t_load = 0; bool applied = false; std::vector<std::vector<int>> kept;
        auto t0 = clk::now(); K.reset_counts();
        if (!a.load_prefix.empty()) {
            std::vector<llama_token> ptoks(a.n_ctx); size_t np = 0;
            if (!llama_state_load_file(ctx, a.load_prefix.c_str(), ptoks.data(), ptoks.size(), &np)) {
                fprintf(stderr, "failed to load prefix state %s\n", a.load_prefix.c_str()); return 1;
            }
            pos0 = (int) np;
            std::ifstream cf(a.load_prefix + ".counts", std::ios::binary);
            for (auto & v : g_cnt) cf.read((char *) v.data(), (std::streamsize) (v.size() * sizeof(double)));
            if (!cf) { fprintf(stderr, "failed to read %s.counts\n", a.load_prefix.c_str()); return 1; }
            t_load = secs(t0);
            if (a.k > 0 && a.suffix_mode == "masked") { kept = K.predict(a.k); K.apply(kept); applied = true; }
            fprintf(stderr, "KEEP prefix %d tok loaded in %.2fs (suffix mode %s)\n", pos0, t_load, a.suffix_mode.c_str());
        }
        g_count = saving || (a.k > 0 && !applied);
        if (pf_seq) for (int l = 0; l < NPHYS; ++l) advise_layer(l, MADV_SEQUENTIAL);
        if (pf_ahead) { g_ahead = true; advise_layer(0, MADV_WILLNEED); }
        decode(ctx, toks, pos0, false); g_count = false; g_ahead = false;
        if (pf_seq) for (int l = 0; l < NPHYS; ++l) advise_layer(l, MADV_NORMAL);  // decode reads at random
        double tp = secs(t0) - t_load;
        if (saving) {
            if (!llama_state_save_file(ctx, a.save_prefix.c_str(), toks.data(), toks.size())) {
                fprintf(stderr, "failed to save prefix state %s\n", a.save_prefix.c_str()); return 1;
            }
            std::ofstream cf(a.save_prefix + ".counts", std::ios::binary);
            for (auto & v : g_cnt) cf.write((const char *) v.data(), (std::streamsize) (v.size() * sizeof(double)));
            std::ifstream sz(a.save_prefix, std::ios::binary | std::ios::ate);
            fprintf(stderr, "KEEP saved prefix %d tok, prefill %.1fs, state %.1f MiB\n", n, tp, (double) sz.tellg() / 1048576.0);
            return 0;
        }
        if (a.k > 0 && !applied) { kept = K.predict(a.k); K.apply(kept); }
        if (a.k > 0) { Evictor E; E.init(model); E.run(kept, a.evict); }
        auto * smpl = llama_sampler_init_greedy();
        int pos = pos0 + n, ngen = 0; std::string out; auto t1 = clk::now(); std::vector<double> tt;
        while (ngen < a.n_gen) {
            llama_token t = llama_sampler_sample(smpl, ctx, -1);
            if (llama_vocab_is_eog(vocab, t)) break;
            char piece[256]; int l = llama_token_to_piece(vocab, t, piece, sizeof piece, 0, true);
            out.append(piece, std::max(0, l)); ++ngen;
            decode(ctx, {t}, pos++, false); tt.push_back(secs(t1));
        }
        double td = secs(t1);
        K.restore();
        printf("%s\n", out.c_str());
        fprintf(stderr, "KEEP k=%d prompt %d tok %.1fs (%.1f tok/s) | decode %d tok %.1fs (%.2f tok/s)\n",
                a.k, n, tp, n / tp, ngen, td, ngen / td);
        if (ngen >= 8) { int h = ngen / 2; fprintf(stderr, "KEEP k=%d decode second half %d tok %.1fs (%.2f tok/s)\n",
                a.k, ngen - h, tt.back() - tt[h - 1], (ngen - h) / (tt.back() - tt[h - 1])); }
        return 0;
    }

    // eval mode: items.jsonl lines {"p":[...],"r":[...]}
    std::vector<std::vector<std::vector<int>>> statics;
    for (auto & s : a.statics) statics.push_back(load_set(s, NPHYS));
    std::ifstream f(a.items); std::string line; int item = 0;
    std::map<std::string, std::vector<double>> kl, top1;
    while (std::getline(f, line) && item < a.max_items) {
        size_t rp = line.find("\"r\"");
        std::vector<int> p = parse_ints(line.substr(0, rp)), r = parse_ints(line.substr(rp));
        const int R = (int) r.size() - 1;  // positions predicting r[1..]
        auto run = [&](const char * label, int variant) -> std::vector<float> {
            llama_memory_clear(llama_get_memory(ctx), true);
            K.reset_counts(); g_count = (variant == 1);
            decode(ctx, p, 0, false); g_count = false;
            if (variant == 1) K.apply(K.predict(a.k));
            else if (variant >= 2) K.apply(statics[variant - 2]);
            decode(ctx, std::vector<int>(r.begin(), r.end() - 1), (int) p.size(), true);
            K.restore();
            (void) label;
            return logsoftmax_rows(ctx, R, nv);
        };
        auto t0 = clk::now();
        std::vector<float> d = run("dense", 0);
        std::vector<std::string> labels = {"keep_T"};
        for (auto & s : a.statics) labels.push_back(s.substr(s.find_last_of('/') + 1));
        for (int v = 0; v < (int) labels.size(); ++v) {
            std::vector<float> m = run(labels[v].c_str(), v + 1);
            double s = 0, agree = 0;
            for (int i = 0; i < R; ++i) {
                const float * dr = &d[(size_t) i * nv]; const float * mr = &m[(size_t) i * nv];
                double k1 = 0; for (int j = 0; j < nv; ++j) k1 += std::exp(dr[j]) * (dr[j] - mr[j]);
                s += k1;
                agree += (std::max_element(dr, dr + nv) - dr) == (std::max_element(mr, mr + nv) - mr);
            }
            kl[labels[v]].push_back(s / R); top1[labels[v]].push_back(agree / R);
        }
        ++item;
        fprintf(stderr, "item %d (%zu+%zu tok) %.0fs:", item, p.size(), r.size(), secs(t0));
        for (auto & kv : kl) fprintf(stderr, " %s kl=%.3f", kv.first.c_str(), kv.second.back());
        fprintf(stderr, "\n");
    }
    printf("{\"k\": %d, \"n_items\": %d", a.k, item);
    for (auto & kv : kl) {
        double s = 0, t = 0; for (size_t i = 0; i < kv.second.size(); ++i) { s += kv.second[i]; t += top1[kv.first][i]; }
        printf(", \"%s\": {\"kl\": %.4f, \"top1\": %.4f}", kv.first.c_str(), s / item, t / item);
    }
    printf("}\n");
    return 0;
}
