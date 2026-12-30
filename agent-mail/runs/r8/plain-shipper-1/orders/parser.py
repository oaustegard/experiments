"""Parse raw order CSV text into merged order lines and rejections.

Contract:
    parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                        rejected:list[tuple n:int reason:str])
"""


def _is_skipped(line):
    stripped = line.strip()
    return stripped == "" or stripped.startswith("#")


def parse(text):
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_seen = False

    for n, raw in enumerate(text.splitlines(), start=1):
        if _is_skipped(raw):
            continue

        if not header_seen:
            header_seen = True
            if raw.replace(" ", "").lower() == "order_id,sku,qty":
                continue

        fields = [f.strip() for f in raw.split(",")]
        if len(fields) != 3 or fields[0] == "" or fields[1] == "":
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
