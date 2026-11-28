import re
from collections import Counter

def top_words(text: str, n: int):
    words = re.findall(r"[A-Za-z]+", text)
    return Counter(w.lower() for w in words).most_common(n)
