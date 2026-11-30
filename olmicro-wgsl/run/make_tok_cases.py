"""Write test/tok_cases.json: 40 strings with the reference ids from the Python
`tokenizers` library, for checking the browser tokenizer (web/tokenizer.js).

Run with `python3 -I` because tokenizer.json comes from the Hub (untrusted data):

    python3 -I olmicro-wgsl/run/make_tok_cases.py
"""
import json
import os
import sys

from tokenizers import Tokenizer

TOK = "/home/user/olmicro-dl/tokenizer.json"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "test", "tok_cases.json")

SENTENCES = [
    "Olmicro is a family of open language models that share one hybrid architecture, one data mix and one training recipe.",
    "The 275M model has 10 layers, eight of them Gated DeltaNet and two full attention, with a hidden size of 640.",
    "Prices in 2026 were $3.50 per 1,000,000 tokens, roughly 0.0035 cents each; ask again in 2027!",
    "Naïve café owners in Zürich said résumés, façades and piñatas were the hardest things to type on a phone.",
    "Filler text is useless here: we want realistic prose, with commas, colons: semicolons; and dashes — like this.",
    "Les enfants jouent dans le jardin; die Kinder spielen im Garten; Blåbærsyltetøy er godt på brød, sier Ørjan.",
    "\"Why?\" she asked. \"Because it is the test,\" he replied, counting 1, 2, 3, ... up to 100 without stopping.",
    "Browsers run the tokenizer, the model and the sampler on the GPU, and the page reports every step it takes.",
]


def paragraph(n=2000):
    out = ""
    i = 0
    while len(out) < n:
        out += SENTENCES[i % len(SENTENCES)] + " "
        i += 1
    out = out[:n]
    assert len(out) == n, len(out)
    return out


CASES = [
    ("plain_english", "The quick brown fox jumps over the lazy dog."),
    ("leading_spaces", "   leading spaces"),
    ("trailing_spaces", "trailing spaces   "),
    ("multiple_internal_spaces", "a    b     c      d"),
    ("only_spaces", "   "),
    ("single_space", " "),
    ("newlines", "line one\nline two\n\n\nafter blank lines\n"),
    ("tabs", "col1\tcol2\t\tcol4\n1\t2\t\t4"),
    ("crlf", "windows\r\nline endings\r\n"),
    ("leading_trailing_newlines", "\n\nstart and end\n\n"),
    ("short_number", "12345"),
    ("long_number_pi", "3.14159265358979323846264338327950288419716939937510"),
    ("long_digit_run", "0000000000000000000000000000000000000000000000001"),
    ("mixed_numbers", "1,000,000 and 1_000 and 2026-11-30T19:21:00Z 9999999999999"),
    ("punct_run_bang", "Wait!!!??? Really?!?!?! ...... yes......"),
    ("punct_run_symbols", "--------==========>>>>>>>>> <<<<<<<<<<<< |||||| ~~~~~~"),
    ("punct_brackets", "(\"a\", 'b') [c] {d} <e> ~!@#$%^&*()_+ `x`"),
    ("code_python", "def square(x):\n    return x ** 2 + 1  # square it\n\nprint(square(3))\n"),
    ("code_js", "const add = (a, b) => a + b;\nconsole.log(add(1, 2), `t=${Date.now()}`);\n"),
    ("code_json", "{\"name\": \"olmicro\", \"size\": 275, \"tags\": [\"lm\", \"gdn\"], \"ok\": true, \"x\": null}"),
    ("url_and_markdown", "# Title\n\n- item *one*\n- item **two**\n\n```\nhttps://example.com/p?q=1&r=two#frag\n```"),
    ("emoji", "I ❤️ tokenizers 🚀🔥👍🏽 family 👨‍👩‍👧 ok"),
    ("cjk", "東京は日本の首都です。我爱编程。日本語のテキスト。한국어 문장."),
    ("accented_latin", "café naïve résumé Zürich façade piñata Ångström"),
    ("combining_marks", "é (decomposed) vs é (precomposed)"),
    ("norwegian", "Blåbærsyltetøy: æøå ÆØÅ på Østlandet, Ørsta og Ålesund."),
    ("empty", ""),
    ("special_endoftext", "<|endoftext|>"),
    ("special_chatml_inline", "start<|im_start|>user\nhi<|im_end|>tail"),
    ("special_fim_pad", "<|fim_prefix|>def f():<|fim_suffix|>\n    pass<|fim_middle|><|pad|>"),
    ("special_text_near_miss", "<|endoftext> and <|endoftext|x and <|ENDOFTEXT|>"),
    ("contractions", "I'm sure we'll go; they're here, you've said it, it'd be fine, I'LL TRY"),
    ("math_symbols", "∑ᵢ xᵢ² ≤ ∞ → ∀x ∈ ℝ, α β γ"),
    ("devanagari", "नमस्ते दुनिया"),
    ("arabic", "مرحبا بالعالم"),
    ("control_nul", "nul\u0000char and bell\u0007"),
    ("repeated_words", "the the the the the the the the the the"),
    ("long_word", "supercalifragilisticexpialidocious pneumonoultramicroscopicsilicovolcanoconiosis"),
    ("punct_spacing", "word , word . word ! word ?"),
    ("paragraph_2000", paragraph(2000)),
]


def main():
    assert len(CASES) == 40, len(CASES)
    assert len(dict(CASES)["paragraph_2000"]) == 2000
    tok = Tokenizer.from_file(TOK)
    rows = []
    py_rt_fail = []
    for name, text in CASES:
        ids = tok.encode(text).ids
        back = tok.decode(ids, skip_special_tokens=False)
        if back != text:
            py_rt_fail.append(name)
        rows.append({"name": name, "text": text, "ids": ids})
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"source": "tokenizers " + __import__("tokenizers").__version__ + " Tokenizer.from_file(tokenizer.json).encode(s).ids",
                   "cases": rows}, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("wrote", OUT, "cases:", len(rows))
    print("python decode(encode(s), skip_special_tokens=False) == s failures:", py_rt_fail or "none")
    print("total ids:", sum(len(r["ids"]) for r in rows))
    return 0


if __name__ == "__main__":
    sys.exit(main())
