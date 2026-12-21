"""A scripted OpenAI-compatible chat server for testing the lane extension with the real pi CLI.

Each POST /v1/chat/completions gets the next reply from SCRIPT as an SSE stream and its request
body is appended to the JSONL file named by argv[2]. Used by pi_ext/ext_test.py.
"""
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SCRIPT = [
    {"reasoning": "planning the whole thing " * 50, "finish": "length"},
    {"reasoning": "a plan", "finish": "stop"},
    {"reasoning": "read it", "call": ("read", {"file_path": "a.txt"}), "finish": "tool_calls"},
    {"call": ("edit", {"filePath": "a.txt", "old_string": "hello", "new_string": "bye"}), "finish": "tool_calls"},
    {"call": ("write", {"file_path": "b.txt", "content": "new file\n"}), "finish": "tool_calls"},
    {"text": "All done.", "finish": "stop"},
    {"text": "Checked again.\nRESULT: pass - changed a.txt and wrote b.txt", "finish": "stop"},
]
if len(sys.argv) > 3:
    with open(sys.argv[3]) as fh:
        SCRIPT = json.load(fh)
state = {"n": 0}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        with open(sys.argv[2], "a") as f:
            f.write(json.dumps(body) + "\n")
        step = SCRIPT[min(state["n"], len(SCRIPT) - 1)]
        state["n"] += 1
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()

        def send(delta, finish=None, usage=None):
            ch = {"id": "x", "object": "chat.completion.chunk", "created": 0, "model": "m",
                  "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}
            if usage:
                ch["usage"] = usage
            self.wfile.write(f"data: {json.dumps(ch)}\n\n".encode())

        send({"role": "assistant"})
        if "reasoning" in step:
            send({"reasoning_content": step["reasoning"]})
        if "text" in step:
            send({"content": step["text"]})
        if "call" in step:
            name, args = step["call"]
            send({"tool_calls": [{"index": 0, "id": f"call{state['n']}", "type": "function",
                                  "function": {"name": name, "arguments": json.dumps(args)}}]})
        send({}, step["finish"], {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15})
        self.wfile.write(b"data: [DONE]\n\n")


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
