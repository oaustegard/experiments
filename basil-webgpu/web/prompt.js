// Prompt construction: port of prompt.py (formatting.py + model.build_prompt).
//   <|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n   (+ <think>\n\n</think>\n\n when not thinking)
// left-padded with <|pad|> to a multiple of 32. User text is encoded with the added tokens removed, as one
// string "user\n"+prompt, so markup a user types never becomes a control token.
import { Tokenizer } from 'https://cdn.jsdelivr.net/npm/@huggingface/tokenizers@0.2.0/dist/tokenizers.min.mjs';
export const BLOCK = 32;
const SPECIAL = { im_start: '<|im_start|>', im_end: '<|im_end|>', think: '<think>', think_end: '</think>', eos: '<|endoftext|>', pad: '<|pad|>' };

export class PromptBuilder {
  constructor(tokenizerJson, tokenizerConfig = {}) {
    this.tok = new Tokenizer(tokenizerJson, tokenizerConfig);
    const plain = JSON.parse(JSON.stringify(tokenizerJson));
    plain.added_tokens = [];
    this.textTok = new Tokenizer(plain, tokenizerConfig);
    this.ids = {};
    for (const [k, v] of Object.entries(SPECIAL)) {
      const id = this.tok.token_to_id(v);
      if (id === undefined || id === null) throw new Error(`tokenizer has no ${v}`);
      this.ids[k] = id;
    }
  }
  text(s) { return s ? Array.from(this.textTok.encode(s, { add_special_tokens: false }).ids) : []; }
  build(prompt, think = false) {
    const i = this.ids;
    let ctx = [i.im_start, ...this.text('user\n' + prompt), i.im_end, ...this.text('\n'), i.im_start, ...this.text('assistant\n')];
    if (!think) { const sep = this.text('\n\n'); ctx = ctx.concat([i.think], sep, [i.think_end], sep); }
    const pad = (BLOCK - (ctx.length % BLOCK)) % BLOCK;
    return new Array(pad).fill(i.pad).concat(ctx);
  }
  decode(ids) { return this.tok.decode(Array.from(ids), { skip_special_tokens: false }); }
}
