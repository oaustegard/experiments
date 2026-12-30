"""Parse raw order CSV text into order lines and rejections."""


def parse(text):
    """Parse order text.

    Returns (lines, rejected):
      lines    - list of dict {n, order, sku, qty}, merged by (order, sku)
      rejected - list of (n, reason) tuples
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    seen_content = False  # whether the first non-blank, non-comment line was seen

    for n, raw in enumerate(text.split("\n"), start=1):
        line = raw.rstrip("\r")
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if not seen_content:
            seen_content = True
            if "".join(stripped.split()).lower() == "order_id,sku,qty":
                continue  # header

        fields = [f.strip() for f in line.split(",")]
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
