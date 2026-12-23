"""An OpenAI chat endpoint over llama-server's token API, so lane_agent.py runs unchanged against llama.cpp.

llama-server's own chat endpoint renders the whole conversation again each turn, and any difference from what the model
wrote loses its cached state (a Mamba state cannot rewind). This keeps one token list per lane and only appends to it.
It honours vLLM's `thinking_token_budget`: when the budget is spent it closes the thinking and lets the reply go on.
"""
import json
import re
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

STATE = {}


def make(api, template, think_end, log=lambda *a: None):
    import jinja2
    env = jinja2.Environment(trim_blocks=True, lstrip_blocks=True, extensions=["jinja2.ext.loopcontrols"])
    env.filters["tojson"] = lambda x, **k: json.dumps(x, ensure_ascii=False)
    chat = env.from_string(template)

    def post(path, body):
        q = urllib.request.Request(api + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
        with urllib.request.urlopen(q, timeout=7200) as r:
            return json.load(r)

    def tok(s):
        return post("/tokenize", {"content": s, "add_special": False, "parse_special": True})["tokens"]

    def parse(body, tools):
        types = {t["function"]["name"]: {k: v["type"] for k, v in t["function"]["parameters"]["properties"].items()} for t in tools}
        out = []
        for name, inner in re.findall(r"<function=([^>\n]+)>(.*?)(?:</function>|\Z)", body, re.S):
            name = name.strip()
            args = {}
            for k, v in re.findall(r"<parameter=([^>\n]+)>\n?(.*?)\n?</parameter>", inner, re.S):
                kind = types.get(name, {}).get(k)
                try:
                    args[k] = int(v) if kind == "integer" else v.strip().lower() == "true" if kind == "boolean" else v
                except ValueError:
                    args[k] = v
            out.append({"id": f"c{len(out)}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}})
        return out

    def plain(m):
        """A message as the template wants it: tool arguments as an object."""
        calls = [{"function": {"name": c["function"]["name"], "arguments": json.loads(c["function"]["arguments"])}} for c in m.get("tool_calls") or []]
        return m | {"tool_calls": calls} if calls else m

    def reply(slot, lane, q):
        msgs, tools = q["messages"], q.get("tools") or []
        s = STATE.get(lane)
        if s is None:
            s = STATE[lane] = {"t": tok(chat.render(messages=[plain(m) for m in msgs], tools=tools, add_generation_prompt=False)), "k": len(msgs), "pending": None}
        if s["pending"] and len(msgs) > s["k"] and msgs[s["k"]]["role"] == "assistant":
            s["t"] += s["pending"] + tok("<|im_end|>\n")
            s["k"] += 1
        s["pending"] = None
        rest, s["k"] = msgs[s["k"]:], len(msgs)
        text = ""
        for i, m in enumerate(rest):
            if m["role"] == "tool":
                text += ("<|im_start|>tool\n" if i == 0 or rest[i - 1]["role"] != "tool" else "") + f"<tool_response>\n{m['content']}\n</tool_response>\n"
                if i + 1 == len(rest) or rest[i + 1]["role"] != "tool":
                    text += "<|im_end|>\n"
            else:
                text += f"<|im_start|>{m['role']}\n{m['content']}<|im_end|>\n"
        if text:
            s["t"] += tok(text)

        think, budget, left = q["chat_template_kwargs"]["enable_thinking"], q.get("thinking_token_budget"), q["max_tokens"]
        head = "<|im_start|>assistant\n<think>" + ("" if think else "</think>")
        made, out, wrote, cached, cut = tok(head), "", 0, None, False
        while True:
            open_ = think and "</think>" not in out
            n = min(left, max(1, budget - wrote)) if budget and open_ else left
            r = post("/completion", {"prompt": s["t"] + made, "n_predict": n, "temperature": 1.0, "top_p": 0.95, "top_k": 0, "min_p": 0,
                                     "cache_prompt": True, "id_slot": slot, "return_tokens": True, "stop": ["</tool_response>"]})
            cached = r["timings"].get("cache_n", 0) if cached is None else cached
            made += r["tokens"]
            out += r["content"]
            wrote += len(r["tokens"])
            left -= len(r["tokens"])
            if r.get("stop_type") != "limit" or left <= 0:
                break
            if budget and think and "</think>" not in out:
                made += tok(think_end)
                out += think_end
                cut = True
        while made and made[-1] in (2, 11):     # end-of-text and <|im_end|>, which the next turn adds
            made.pop()
        s["pending"] = made
        thought, _, body = out.partition("</think>") if think else ("", "", out)
        calls = parse(body, tools)
        did = calls[0]["function"]["name"] + " " + calls[0]["function"]["arguments"] if calls else "SAYS " + body.strip()
        log(lane, f"{len(s['t'])} ctx, {wrote} written, {len(thought)} thinking chars{' CUT' if cut else ''} |", " ".join(did.split())[:110])
        msg = {"role": "assistant", "content": body.split("<tool_call>")[0].strip() or None, "reasoning": thought.strip()}
        if calls:
            msg["tool_calls"] = calls
        return {"choices": [{"message": msg, "finish_reason": "tool_calls" if calls else "length" if left <= 0 else "stop"}],
                "usage": {"prompt_tokens": len(s["t"]), "completion_tokens": wrote, "total_tokens": len(s["t"]) + len(made),
                          "prompt_tokens_details": {"cached_tokens": cached}}}

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            q = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            _, slot, lane = self.path.split("/", 2)
            try:
                code, out = 200, reply(int(slot), lane, q)
            except Exception as e:
                code, out = 500, {"error": repr(e)}
                log(lane, "SHIM ERROR", repr(e)[:300])
            out = json.dumps(out).encode()
            self.send_response(code)
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

    return ThreadingHTTPServer(("127.0.0.1", 0), H)
