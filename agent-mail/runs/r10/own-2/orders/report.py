from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    d = Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return f"{d:.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocated, rejected_alloc = allocate(lines, stock)

    rejected = sorted(list(rejected_parse) + list(rejected_alloc), key=lambda r: r[0])

    # group allocated lines by order, keeping input order within each order
    groups = {}
    for line in allocated:
        groups.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(groups):
        group = groups[order_id]
        priced = price_order(group, catalog)
        out = [f"ORDER {order_id}"]
        for src, pl in zip(group, priced["lines"]):
            name = catalog[src["sku"]]["name"]
            text = (
                f"  {src['sku']} {name} x{src['filled']} "
                f"@ {_money(pl['unit'])} = {_money(pl['total'])}"
            )
            if src["backorder"] > 0:
                text += f" (backorder {src['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        status = (
            "PARTIAL" if any(s["backorder"] > 0 for s in group) else "COMPLETE"
        )
        out.append(f"  status {status}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
