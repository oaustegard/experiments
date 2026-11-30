// Tokenizer for allenai/olmicro-275m-base: byte-level BPE, GPT-style split regex,
// no BOS, no EOS added on encode (the post-processor is a bare sequence).
//
// Library: @huggingface/tokenizers at one exact version, pure JS, loaded from jsDelivr.
// The import is dynamic and the logic lives in makeTokenizer(), so the Node check
// (test/tok_check.mjs) runs the same encode/decode code against node_modules.
//
//   const tok = await loadTokenizer('./models/olmicro-275m-base/');
//   tok.encode('Hello world')   -> [13347, 1070]
//   tok.decode([13347, 1070])   -> 'Hello world'
//   tok.eosId                   -> 100257 (<|endoftext|>)

export const TOKENIZERS_VERSION = '0.2.0';
export const TOKENIZERS_URL =
  `https://cdn.jsdelivr.net/npm/@huggingface/tokenizers@${TOKENIZERS_VERSION}/+esm`;

// lib: the module namespace of @huggingface/tokenizers (needs .Tokenizer).
// tokenizerJson, tokenizerConfig: parsed tokenizer.json and tokenizer_config.json.
export function makeTokenizer(lib, tokenizerJson, tokenizerConfig) {
  const tok = new lib.Tokenizer(tokenizerJson, tokenizerConfig);
  const eosToken = tokenizerConfig.eos_token;
  const eosId = tok.token_to_id(eosToken);
  if (typeof eosId !== 'number') {
    throw new Error(`eos_token ${JSON.stringify(eosToken)} is not in tokenizer.json`);
  }
  return {
    eosId,
    // Same defaults as Python Tokenizer.encode(text).ids.
    encode(text) {
      return Array.from(tok.encode(text).ids);
    },
    // skipSpecial defaults to false so decode(encode(s)) === s, special-token text included.
    decode(ids, { skipSpecial = false } = {}) {
      const list = Array.from(ids);
      // The library throws on an empty list; the answer for no ids is ''.
      if (list.length === 0) return '';
      return tok.decode(list, { skip_special_tokens: skipSpecial });
    },
  };
}

// baseUrl: a directory URL or path holding tokenizer.json and tokenizer_config.json.
export async function loadTokenizer(baseUrl) {
  const lib = await import(/* @vite-ignore */ TOKENIZERS_URL);
  const root = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const [tokenizerJson, tokenizerConfig] = await Promise.all(
    ['tokenizer.json', 'tokenizer_config.json'].map(async (name) => {
      const res = await fetch(root + name);
      if (!res.ok) throw new Error(`fetch ${root + name} failed: HTTP ${res.status}`);
      return res.json();
    }),
  );
  return makeTokenizer(lib, tokenizerJson, tokenizerConfig);
}
