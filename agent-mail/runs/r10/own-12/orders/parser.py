"""Parse raw order CSV text into order lines and rejections.

Contract:
    parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                        rejected:list[tuple n:int reason:str])
"""


def parse(text):
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    seen_content = False  # becomes True at the first non-blank, non-comment line

    for n, raw in enumerate(text.splitlines(), 1):
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if not seen_content:
            seen_content = True
            if "".join(raw.split()).lower() == "order_id,sku,qty":
                continue  # header

        parts = [p.strip() for p in raw.split(",")]
        if len(parts) != 3 or not parts[0] or not parts[1]:
            rejected.append((n, "bad format"))
            continue

        order, sku, qty_text = parts[0].upper(), parts[1].upper(), parts[2]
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
