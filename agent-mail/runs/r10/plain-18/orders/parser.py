"""Parse raw order CSV text into order lines and rejections."""


def parse(text):
    """parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int], rejected:list[tuple n:int reason:str])

    Line numbers are physical, 1-based. Blank lines and comments are ignored.
    The first non-blank, non-comment line may be a header 'order_id,sku,qty'.
    Accepted lines with the same (order, sku) are merged, keeping the first
    line's number and position. Rejections are never merged.
    """
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    seen_first = False

    for n, raw in enumerate(text.splitlines(), start=1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if not seen_first:
            seen_first = True
            if stripped.replace(" ", "").lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in stripped.split(",")]
        if len(fields) != 3 or not fields[0] or not fields[1]:
            rejected.append((n, "bad format"))
            continue

        order, sku, qty_text = fields[0].upper(), fields[1].upper(), fields[2]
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
