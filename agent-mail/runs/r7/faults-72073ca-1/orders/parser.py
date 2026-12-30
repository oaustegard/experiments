"""Parse raw order CSV text into order lines and rejections."""


def parse(text):
    """Parse order text.

    Returns (lines, rejected):
      lines    -- list of dict with keys n, order, sku, qty (merged, first-seen order)
      rejected -- list of tuples (n, reason)
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_checked = False

    for n, raw in enumerate(text.split("\n"), start=1):
        raw = raw.rstrip("\r")
        stripped = raw.strip()
        if stripped == "" or stripped.startswith("#"):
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
        order = order.upper()
        sku = sku.upper()
        if order == "" or sku == "":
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
