"""Parse raw order CSV text into merged order lines and rejections."""


def parse(text: str):
    """Return (lines, rejected).

    lines: list of dicts with keys n, order, sku, qty, in input order.
           Lines with the same (order, sku) are merged; the merged line keeps
           the line number and position of the first one.
    rejected: list of (n, reason) tuples, reason is 'bad format' or 'bad qty'.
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
        if len(fields) != 3 or not fields[0] or not fields[1]:
            rejected.append((n, "bad format"))
            continue

        order = fields[0].upper()
        sku = fields[1].upper()
        try:
            qty = int(fields[2])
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
