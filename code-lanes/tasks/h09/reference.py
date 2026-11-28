import re

def title_case(text: str) -> str:
    return re.sub(r"\S+", lambda m: m.group()[:1].upper() + m.group()[1:].lower(), text)
