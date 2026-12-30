"""Parse raw order CSV text into order lines and rejections.

Contract:
    parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int],
                        rejected:list[tuple n:int reason:str])
"""


HEADER = "order_id,sku,qty"


def parse(text):
    lines = []
    rejected = []
    index = {}  # (order, sku) -> position in lines
    header_pending = True

    for n, raw in enumerate(text.split("\n"), start=1):
        line = raw.rstrip("\r")
        stripped = line.strip()
        if stripped == "" or stripped.startswith("#"):
            continue

        if header_pending:
            header_pending = False
            if line.replace(" ", "").lower() == HEADER:
                continue

        fields = [f.strip() for f in line.split(",")]
        if len(fields) != 3 or fields[0] == "" or fields[1] == "":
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
