"""Parse raw order CSV text into order lines and rejections."""


def _is_header(stripped):
    return "".join(stripped.split()).lower() == "order_id,sku,qty"


def parse(text):
    """Return (lines, rejected).

    lines: list of dict with keys n, order, sku, qty, in input order,
           with accepted lines having the same (order, sku) merged.
    rejected: list of (n, reason) tuples, reason 'bad format' or 'bad qty'.
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_checked = False

    for n, raw in enumerate(text.splitlines(), 1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if not header_checked:
            header_checked = True
            if _is_header(stripped):
                continue

        fields = [f.strip() for f in raw.split(",")]
        if len(fields) != 3:
            rejected.append((n, "bad format"))
            continue
        order, sku, qty_text = fields
        order = order.upper()
        sku = sku.upper()
        if not order or not sku:
            rejected.append((n, "bad format"))
            continue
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
