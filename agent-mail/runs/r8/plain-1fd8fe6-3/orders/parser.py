"""Parse raw order CSV text into order lines and rejections."""


def parse(text: str):
    """Return (lines, rejected).

    lines: list of dict with keys n (first physical line number), order, sku, qty.
    rejected: list of (line number, reason) tuples.
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    seen_content = False  # has a non-blank, non-comment line been seen yet?

    for n, raw in enumerate(text.splitlines(), 1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if not seen_content:
            seen_content = True
            if "".join(stripped.split()).lower() == "order_id,sku,qty":
                continue  # header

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
