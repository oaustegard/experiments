"""Parse raw order CSV text into order lines, collecting rejections."""


def parse(text: str):
    """Return (lines, rejected).

    lines: list of dicts with keys n (1-based physical line number), order (str, uppercased),
           sku (uppercased str), qty (int > 0). Same (order, sku) lines are merged,
           keeping the first occurrence's n and position.
    rejected: list of (n, reason) tuples, reason is 'bad format' or 'bad qty'.
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_seen = False  # only the first non-blank, non-comment line may be a header

    for n, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if not header_seen:
            header_seen = True
            if "".join(raw.split()).lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in raw.split(",")]
        if len(fields) != 3 or not fields[0] or not fields[1]:
            rejected.append((n, "bad format"))
            continue

        order, sku, qty_text = fields[0].upper(), fields[1].upper(), fields[2]
        try:
            qty = int(qty_text)
        except ValueError:
            qty = 0
        if qty <= 0:
            rejected.append((n, "bad qty"))
            continue

        key = (order, sku)
        if key in index:
            lines[index[key]]["qty"] += qty
        else:
            index[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
