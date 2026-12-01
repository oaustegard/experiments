"""ChatML encoding for the SFT Olmicro, exactly as sft/README.md specifies (and the page reproduces in JS).
Per message: [100264] + tok(role + "\n") + tok(content.strip()) + [100265] + tok("\n"); the generation prompt
ends at tok("assistant\n"). No BOS. Stop on 100265 or 100257."""
IM_START, IM_END, EOT = 100264, 100265, 100257
STOPS = (IM_END, EOT)


def enc(tok, s):
    return tok.encode(s, add_special_tokens=False).ids


def message_ids(tok, role, content):
    return [IM_START] + enc(tok, role + "\n") + enc(tok, content.strip()) + [IM_END] + enc(tok, "\n")


def prompt_ids(tok, messages, gen=True):
    ids = []
    for m in messages:
        ids += message_ids(tok, m["role"], m["content"])
    if gen:
        ids += [IM_START] + enc(tok, "assistant\n")
    return ids
