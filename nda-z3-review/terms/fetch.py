"""Fetch the public documents in sources.json as markdown (via the r.jina.ai reader), strip navigation, record hashes.
The texts stay out of git (docs/ is ignored); sources.json keeps the URL and the sha256 of what was analysed."""
import concurrent.futures as cf
import datetime
import hashlib
import json
import re
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
LINK = re.compile(r"!?\[[^\]]*\]\([^)]*\)")


def clean(md: str) -> str:
    body = md.split("Markdown Content:", 1)[-1]
    keep = []
    for line in body.splitlines():
        s = line.strip()
        stripped = LINK.sub("", s).strip(" *#|-[]()")
        if s and len(stripped) < 0.4 * len(s) and len(stripped) < 60:
            continue                                   # navigation: a line that is mostly links
        keep.append(line)
    return re.sub(r"\n{3,}", "\n\n", "\n".join(keep)).strip() + "\n"


def get(key, url):
    raw = subprocess.run(["curl", "-sS", "-m", "90", "https://r.jina.ai/" + url], capture_output=True, text=True).stdout
    text = clean(raw)
    (HERE / "docs" / f"{key}.md").write_text(text)
    return key, text


def main():
    src = json.loads((HERE / "sources.json").read_text())
    (HERE / "docs").mkdir(exist_ok=True)
    today = datetime.date.today().isoformat()
    with cf.ThreadPoolExecutor(6) as ex:
        for key, text in ex.map(lambda k: get(k, src[k]["url"]), src):
            src[key].update(fetched=today, chars=len(text), sha256=hashlib.sha256(text.encode()).hexdigest()[:16])
            print(f"{key:20} {len(text):7}")
    (HERE / "sources.json").write_text(json.dumps(src, indent=1) + "\n")


if __name__ == "__main__":
    main()
