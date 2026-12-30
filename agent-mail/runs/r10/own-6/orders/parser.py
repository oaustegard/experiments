"""Parse raw order CSV text into order lines and rejections."""


def parse(text):
    """Return (lines, rejected).

    lines: list of dicts with keys n, order, sku, qty (input order, merged by (order, sku)).
    rejected: list of (n, reason) tuples in line order.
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
            if stripped.replace(" ", "").lower() == "order_id,sku,qty":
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
