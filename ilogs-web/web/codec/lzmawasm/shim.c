/* Freestanding runtime for liblzma on wasm32: mem* functions, a bump allocator
   that JS resets before each operation, and the three entry points. */
#include <stddef.h>
#include <stdint.h>
#include "lzma.h"

void *memcpy(void *d, const void *s, size_t n) { return __builtin_memcpy(d, s, n); }   /* memory.copy */
void *memmove(void *d, const void *s, size_t n) { return __builtin_memmove(d, s, n); }
void *memset(void *d, int c, size_t n) { return __builtin_memset(d, c, n); }           /* memory.fill */
int memcmp(const void *a, const void *b, size_t n) {
	const unsigned char *x = a, *y = b;
	for (size_t i = 0; i < n; i++)
		if (x[i] != y[i]) return x[i] < y[i] ? -1 : 1;
	return 0;
}

extern unsigned char __heap_base;
static uintptr_t brk, top;
static void *last;           /* most recent block, for LIFO free */
static size_t last_size;

static void *bump(size_t n) {
	if (!brk) brk = ((uintptr_t)&__heap_base + 15) & ~(uintptr_t)15;
	n = (n + 15) & ~(size_t)15;
	if (n == 0) n = 16;
	uintptr_t need = brk + 16 + n;
	if (need < brk) return 0;
	size_t have = (size_t)__builtin_wasm_memory_size(0) * 65536;
	if (need > have) {
		size_t pages = (need - have + 65535) / 65536;
		if (__builtin_wasm_memory_grow(0, pages) == (size_t)-1) return 0;
	}
	/* header: the block size, 16 bytes before the block */
	uintptr_t p = brk + 16;
	*(size_t *)(p - 16) = n;
	brk = p + n;
	last = (void *)p;
	last_size = n;
	return (void *)p;
}

void *malloc(size_t n) { return bump(n); }
void *calloc(size_t a, size_t b) {
	size_t n = a * b;
	if (a && n / a != b) return 0;
	void *p = bump(n);
	if (p) memset(p, 0, n);   /* reused memory after a reset is not zero */
	return p;
}
void free(void *p) {
	if (p && p == last) { brk = (uintptr_t)p - 16; last = 0; }  /* LIFO only; the rest waits for lz_reset */
}

__attribute__((export_name("lz_reset"))) void lz_reset(void) { brk = 0; last = 0; }
__attribute__((export_name("lz_alloc"))) void *lz_alloc(size_t n) { return bump(n); }

/* Encode in[0..n) into out[0..cap). Returns the output length, or -(lzma_ret) on error.
   raw: LZMA2 raw stream with lzma_lzma_preset(preset) overridden by dict (0 = keep), lc/lp/pb (-1 = keep).
   Same call pattern as CPython's lzma.compress: one RUN with all input, then FINISH. */
static long run(lzma_stream *s, const uint8_t *in, size_t n, uint8_t *out, size_t cap) {
	s->next_in = in; s->avail_in = n; s->next_out = out; s->avail_out = cap;
	lzma_ret r = lzma_code(s, LZMA_RUN);
	if (r != LZMA_OK) { lzma_end(s); return -(long)r; }
	for (;;) {
		r = lzma_code(s, LZMA_FINISH);
		if (r == LZMA_STREAM_END) break;
		if (r != LZMA_OK) { lzma_end(s); return -(long)r; }
		if (s->avail_out == 0) { lzma_end(s); return -(long)LZMA_BUF_ERROR; }
	}
	long len = (long)(cap - s->avail_out);
	lzma_end(s);
	return len;
}

__attribute__((export_name("lz_raw"))) long lz_raw(const uint8_t *in, size_t n, uint8_t *out, size_t cap,
		uint32_t preset, uint32_t dict, int lc, int lp, int pb) {
	lzma_options_lzma o;
	if (lzma_lzma_preset(&o, preset)) return -(long)LZMA_OPTIONS_ERROR;
	if (dict) o.dict_size = dict;
	if (lc >= 0) o.lc = lc;
	if (lp >= 0) o.lp = lp;
	if (pb >= 0) o.pb = pb;
	lzma_filter f[2] = {{LZMA_FILTER_LZMA2, &o}, {LZMA_VLI_UNKNOWN, 0}};
	lzma_stream s = LZMA_STREAM_INIT;
	lzma_ret r = lzma_raw_encoder(&s, f);
	if (r != LZMA_OK) return -(long)r;
	return run(&s, in, n, out, cap);
}

/* xz stream with CRC64 as lzma.compress(data, preset=preset) writes it (lzma_easy_encoder is lzma_lzma_preset + lzma_stream_encoder);
   dict != 0 replaces the preset's dictionary size (the caller then patches the dictionary byte of the block header). */
__attribute__((export_name("lz_xz"))) long lz_xz(const uint8_t *in, size_t n, uint8_t *out, size_t cap, uint32_t preset, uint32_t dict) {
	lzma_options_lzma o;
	if (lzma_lzma_preset(&o, preset)) return -(long)LZMA_OPTIONS_ERROR;
	if (dict) o.dict_size = dict;
	lzma_filter f[2] = {{LZMA_FILTER_LZMA2, &o}, {LZMA_VLI_UNKNOWN, 0}};
	lzma_stream s = LZMA_STREAM_INIT;
	lzma_ret r = lzma_stream_encoder(&s, f, LZMA_CHECK_CRC64);
	if (r != LZMA_OK) return -(long)r;
	return run(&s, in, n, out, cap);
}
