"""shim.py against a stand-in llama-server whose tokens are characters: is every prompt an extension of the last?"""
import json
import sys
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lane_agent
import shim

TEMPLATE = "{% for m in messages %}<|im_start|>{{ m.role }}\n{{ m.content }}<|im_end|>\n{% endfor %}"
CALL = "ok\n<tool_call>\n<function=Read>\n<parameter=file_path>\na.py\n</parameter>\n<parameter=offset>\n7\n</parameter>\n</function>\n</tool_call>"


def test_prompts_only_grow_and_a_spent_budget_closes_the_thinking():
    prompts, script = [], ["x" * 50, CALL, "short</think>fin"]

    class Llama(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            q = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if self.path == "/tokenize":
                out = {"tokens": [ord(c) + 100 for c in q["content"]]}
            else:
                prompts.append("".join(chr(c - 100) for c in q["prompt"]))
                text = script[len(prompts) - 1]
                cut = len(text) >= q["n_predict"]
                text = text[:q["n_predict"]]
                out = {"content": text, "tokens": [ord(c) + 100 for c in text] + ([] if cut else [11]), "timings": {"cache_n": 5},
                       "stop_type": "limit" if cut else "eos"}
            out = json.dumps(out).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

    llama = HTTPServer(("127.0.0.1", 0), Llama)
    srv = shim.make(f"http://127.0.0.1:{llama.server_port}", TEMPLATE, "\nenough</think>")
    for s in (llama, srv):
        threading.Thread(target=s.serve_forever, daemon=True).start()

    def ask(messages, budget):
        q = {"messages": messages, "tools": list(lane_agent.TOOLS.values()), "max_tokens": 1000, "thinking_token_budget": budget,
             "chat_template_kwargs": {"enable_thinking": True}}
        r = urllib.request.Request(f"http://127.0.0.1:{srv.server_port}/0/lane-1", json.dumps(q).encode())
        return json.load(urllib.request.urlopen(r))

    msgs = [{"role": "system", "content": "s"}, {"role": "user", "content": "u"}]
    a = ask(msgs, 50)
    m = a["choices"][0]["message"]
    assert "enough" in m["reasoning"] and m["content"] == "ok"
    assert json.loads(m["tool_calls"][0]["function"]["arguments"]) == {"file_path": "a.py", "offset": 7}
    msgs += [{"role": "assistant", **m}, {"role": "tool", "content": "R"}]
    b = ask(msgs, 400)
    assert b["choices"][0]["message"]["content"] == "fin" and b["choices"][0]["finish_reason"] == "stop"
    assert prompts[1].startswith(prompts[0]) and prompts[2].startswith(prompts[1])
    assert prompts[2].endswith("<tool_response>\nR\n</tool_response>\n<|im_end|>\n<|im_start|>assistant\n<think>")
