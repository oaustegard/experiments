"""Parse raw order CSV text into merged order lines and rejections."""


def parse(text: str):
    """Return (lines, rejected).

    lines: list of dict with keys n, order, sku, qty (merged by (order, sku),
           keeping the position and line number of the first occurrence).
    rejected: list of (n, reason) tuples in line order.
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_checked = False

    for n, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if not header_checked:
            header_checked = True
            if "".join(stripped.split()).lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in raw.split(",")]
        if len(fields) != 3:
            rejected.append((n, "bad format"))
            continue
        order, sku, qty_text = fields
        if not order or not sku:
            rejected.append((n, "bad format"))
            continue
        try:
            qty = int(qty_text)
        except ValueError:
            rejected.append((n, "bad qty"))
            continue
        if qty <= 0:
            rejected.append((n, "bad qty"))
            continue

        order = order.upper()
        sku = sku.upper()
        key = (order, sku)
        if key in index:
            lines[index[key]]["qty"] += qty
        else:
            index[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
