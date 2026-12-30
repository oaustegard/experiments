"""Parse raw order CSV text into order lines and rejections."""


def parse(text):
    """Parse orders CSV text.

    Returns (lines, rejected):
      lines: list of dicts n, order, sku, qty (merged by (order, sku),
             keeping the line number and position of the first occurrence).
      rejected: list of (n, reason) tuples; n is the 1-based physical line.
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_pending = True

    for n, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if header_pending:
            header_pending = False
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
