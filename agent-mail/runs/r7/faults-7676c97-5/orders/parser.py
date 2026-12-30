"""Parse raw order CSV text into merged order lines and rejections."""


def parse(text):
    """Return (lines, rejected).

    lines: list of dicts with keys n, order, sku, qty (first-appearance order,
           same (order, sku) merged with qty summed).
    rejected: list of (n, reason) tuples, reason is 'bad format' or 'bad qty'.
    """
    lines = []
    rejected = []
    index = {}
    header_checked = False

    for n, raw in enumerate(text.split("\n"), start=1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue
        if not header_checked:
            header_checked = True
            if raw.replace(" ", "").lower().strip() == "order_id,sku,qty":
                continue

        parts = [p.strip() for p in s.split(",")]
        if len(parts) != 3 or not parts[0] or not parts[1]:
            rejected.append((n, "bad format"))
            continue

        order, sku, qty_text = parts[0].upper(), parts[1].upper(), parts[2]
        try:
            qty = int(qty_text)
        except ValueError:
            rejected.append((n, "bad qty"))
            continue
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
