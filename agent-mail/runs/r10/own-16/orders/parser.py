"""Parse raw order CSV text into order lines and rejections."""


def parse(text):
    """Return (lines, rejected).

    lines: list of dict with keys n, order, sku, qty (merged per (order, sku),
           keeping the line number and position of the first occurrence).
    rejected: list of (n, reason) tuples in input order.
    """
    lines = []
    rejected = []
    index = {}
    header_pending = True

    for n, raw in enumerate(text.splitlines(), start=1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue

        if header_pending:
            header_pending = False
            if s.replace(" ", "").lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in s.split(",")]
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
