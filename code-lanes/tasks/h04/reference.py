def dedupe_emails(emails):
    seen = set()
    out = []
    for e in emails:
        k = e.lower()
        if k not in seen:
            seen.add(k)
            out.append(e)
    return out
