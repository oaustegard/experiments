"""Parse raw order CSV text into order lines and rejections."""


def _is_blank_or_comment(line):
    stripped = line.strip()
    return stripped == "" or stripped.startswith("#")


def parse(text):
    """Parse orders text.

    Returns (lines, rejected):
      lines    -- list of dict {n, order, sku, qty}, merged by (order, sku),
                  in order of first appearance.
      rejected -- list of (n, reason) tuples.
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_pending = True  # the first non-blank, non-comment line may be a header

    for n, raw in enumerate(text.splitlines(), start=1):
        if _is_blank_or_comment(raw):
            continue

        if header_pending:
            header_pending = False
            if raw.replace(" ", "").lower() == "order_id,sku,qty":
                continue

        fields = raw.split(",")
        if len(fields) != 3:
            rejected.append((n, "bad format"))
            continue
        order, sku, qty_text = (f.strip() for f in fields)
        order = order.upper()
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

        sku = sku.upper()
        key = (order, sku)
        if key in index:
            lines[index[key]]["qty"] += qty
        else:
            index[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
