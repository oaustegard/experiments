import sys, json, base64, time, mimetypes
sys.path.insert(0, '/mnt/skills/user/invoking-gemini/scripts')
import gemini_client as g

def run(name, inputs, fmt=None, gen=None, model="gemini-nano-banana-3", prev=None):
    body = {"model": model, "input": inputs}
    if fmt: body["response_format"] = fmt
    if gen: body["generation_config"] = gen
    if prev: body["previous_interaction_id"] = prev
    t = time.time()
    j = g._rest_request("POST", "interactions", body, timeout=400)
    dt = time.time() - t
    n = 0; texts = []
    def walk(o):
        nonlocal n
        if isinstance(o, dict):
            if o.get("type") == "image" and o.get("data"):
                ext = {"image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg"}.get(o.get("mime_type"), "bin")
                open(f"{name}_{n}.{ext}", "wb").write(base64.b64decode(o["data"])); n += 1
                return
            if o.get("type") == "text" and o.get("text"): texts.append(o["text"])
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(j.get("steps") or j.get("outputs") or j)
    print(name, f"{dt:.0f}s", "images:", n, "usage:", json.dumps(j.get("usage", {}))[:300], "text:", " | ".join(texts)[:300])
    json.dump({k: v for k, v in j.items() if k not in ("steps", "outputs")}, open(f"{name}.meta.json", "w"), indent=1)
    return j

def img(path):
    return {"type": "image", "data": base64.b64encode(open(path, "rb").read()).decode(), "mime_type": mimetypes.guess_type(path)[0]}
