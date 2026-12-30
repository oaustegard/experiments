"""Parse raw order CSV text into order lines and rejections.

Contract: parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                              rejected:list[tuple n:int reason:str])
"""


def parse(text):
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    seen_content = False  # True once the first non-blank, non-comment line has passed

    for n, raw in enumerate(text.split("\n"), 1):
        raw = raw.rstrip("\r")
        stripped = raw.strip()
        if not stripped or stripped.startswith("#"):
            continue

        if not seen_content:
            seen_content = True
            if "".join(raw.split()).lower() == "order_id,sku,qty":
                continue  # header

        fields = [f.strip() for f in raw.split(",")]
        if len(fields) != 3 or not fields[0] or not fields[1]:
            rejected.append((n, "bad format"))
            continue

        order = fields[0].upper()
        sku = fields[1].upper()
        try:
            qty = int(fields[2])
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
