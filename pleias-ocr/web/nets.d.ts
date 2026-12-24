// The interface between the pipeline and the networks. Nothing imports this file: it is the contract that
// nets-gpu.js (the product), run/nets-ort.mjs (onnxruntime) and run/nets-tape.mjs (recorded calls) all meet.
//
// Tensors are flat Float32Array, row-major. x is ink: fround(1 - fround(v / 255)), 0 where padded. Widths and
// ids are Int32Array. A backend may split a batch by rows; it never changes W, because W changes the result.
// The caller sets W exactly as the Python does. Calls run one at a time (nets-gpu.js queues them).
export type RecGroup = "base" | "cjk" | "rtl" | "world" | "hw_latin";

// The nets by name, for ensure(). mathEnc and mathStep are two files: ensure both before a math page.
export type NetName = "orientPage" | "orientLine" | "det" | "routeEnc" | "routePage" | `rec:${RecGroup}`
  | "mathEnc" | "mathStep" | "rel2" | "linenet";

export interface MathState { readonly B: number }                 // opaque; holds the KV cache until mathFree

export interface Nets {
  orientPage(x: Float32Array /*512*512*/): Promise<Float32Array /*4 logits*/>;
  orientLine(x: Float32Array /*B*32*W*/, B: number, W: number, widths: Int32Array): Promise<Float32Array /*B logits*/>;
  // h, w = H/2, W/2. reg is null unless regions was asked for.
  det(x: Float32Array /*H*W*/, H: number, W: number, regions: boolean): Promise<{
    h: number, w: number, seg: Float32Array /*h*w logits*/, dist: Float32Array /*2*h*w: up, down*/,
    reg: Float32Array /*4*h*w logits: image, signature, barcode, qr_code*/ | null }>;
  routeEnc(x: Float32Array /*B*32*W*/, B: number, W: number, widths: Int32Array): Promise<Float32Array /*B*128*/>;
  routePage(emb: Float32Array /*N*128*/, geo: Float32Array /*N*8*/, N: number): Promise<{                 // logits
    script: Float32Array /*N*5*/, ink: Float32Array /*N*/, math: Float32Array /*N*/, hwPage: number }>;
  rec(group: RecGroup, x: Float32Array /*B*64*W*/, B: number, W: number, widths: Int32Array): Promise<{
    T: number /*W/4*/, ids: Int32Array /*B*T argmax*/, peak: Float32Array /*B*T max softmax*/, len: Int32Array /*B*/,
    ink: Float32Array /*B*2*/, emb: Float32Array /*B*192*/ | null }>;                          // emb for "base" only
  mathEnc(x: Float32Array /*B*96*W*/, B: number, W: number, widths: Int32Array): Promise<MathState>;
  // One token for every row; a finished row gets token 0 and its result means nothing. step counts from 0, and
  // each state's steps run in order. banId (-1: none) is removed before the argmax and the softmax.
  mathStep(s: MathState, tok: Int32Array /*B*/, step: number, banId: number): Promise<{
    ids: Int32Array /*B argmax*/, prob: Float32Array /*B, its softmax*/ }>;
  mathFree(s: MathState): void;                                    // always call it, also when the loop threw
  rel2(f: Float32Array /*n*34*/, ge: Float32Array /*n*192*/, emb: Float32Array /*n*192*/, has: Float32Array /*n*/, n: number): Promise<{
    succ: Float32Array /*n*(n+1)*/, start: Float32Array /*n*/,
    same: Float32Array, cell: Float32Array, row: Float32Array, col: Float32Array, before: Float32Array,      // n*n logits
    cls: Int32Array, cspan: Int32Array, rspan: Int32Array /*n argmax*/ }>;
  linenet(x: Float32Array /*H*W*/, H: number, W: number): Promise<Float32Array /*H/2*W/2 logits*/>;
  ensure(name: NetName): Promise<void>;       // downloads and builds a net once; every method calls it itself
}
