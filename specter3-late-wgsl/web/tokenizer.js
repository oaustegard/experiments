// Tokenizer for allenai/specter3-late: Qwen3.5's byte-level BPE (248,320 tokens, the pretokenizer regex with an
// inline (?i:) group, which the library folds to ASCII case-insensitivity). No BOS, no EOS. A query is the added
// token "[Q] " (manifest.q_token, 248077) followed by the text's ids, which is what Python's
// tokenizer.encode("[Q] " + text, add_special_tokens=False) gives: the added token splits the string first.
//
// Library: @huggingface/tokenizers at one exact version, pure JS, loaded from jsDelivr. makeTokenizer holds the
// logic so test/tok_check.mjs runs the same code in Node against node_modules.
//
//   const tok = await loadTokenizer("./models/specter3-late/", manifest.q_token);
//   tok.query("aspirin dose")   -> [248077, ...]

export const TOKENIZERS_VERSION = "0.2.0";
export const TOKENIZERS_URL = `https://cdn.jsdelivr.net/npm/@huggingface/tokenizers@${TOKENIZERS_VERSION}/+esm`;

export function makeTokenizer(lib, tokenizerJson, tokenizerConfig, qToken) {
  const tok = new lib.Tokenizer(tokenizerJson, tokenizerConfig);
  const encode = (text) => Array.from(tok.encode(text, { add_special_tokens: false }).ids);
  return { encode, query: (text) => [qToken, ...encode(text)] };
}

// baseUrl: a directory holding tokenizer.json and tokenizer_config.json.
export async function loadTokenizer(baseUrl, qToken) {
  const lib = await import(/* @vite-ignore */ TOKENIZERS_URL);
  const root = baseUrl.endsWith("/") ? baseUrl : baseUrl + "/";
  const [j, c] = await Promise.all(["tokenizer.json", "tokenizer_config.json"].map(async (name) => {
    const res = await fetch(root + name);
    if (!res.ok) throw new Error(`fetch ${root + name} failed: HTTP ${res.status}`);
    return res.json();
  }));
  return makeTokenizer(lib, j, c, qToken);
}
