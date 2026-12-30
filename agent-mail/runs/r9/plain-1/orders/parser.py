"""Parse raw order text into merged order lines and rejections.

Contract: parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                              rejected:list[tuple n:int reason:str])
"""


def parse(text):
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_pending = True

    for n, raw in enumerate(text.split("\n"), 1):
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

        order, sku = fields[0].upper(), fields[1].upper()
        try:
            qty = int(fields[2])
        except ValueError:
            qty = None
        if qty is None or qty <= 0:
            rejected.append((n, "bad qty"))
            continue

        key = (order, sku)
        if key in index:
            lines[index[key]]["qty"] += qty
        else:
            index[key] = len(lines)
            lines.append({"n": n, "order": order, "sku": sku, "qty": qty})

    return lines, rejected
