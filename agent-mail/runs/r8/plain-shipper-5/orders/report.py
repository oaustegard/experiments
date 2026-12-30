from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _money(value):
    return str(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, inv_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(inv_rejected), key=lambda r: r[0])

    groups = {}
    for line in allocated:
        groups.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(groups):
        group = groups[order_id]
        priced = price(group, catalog)
        block = [f"ORDER {order_id}"]
        for line, p in zip(group, priced["lines"]):
            name = catalog[line["sku"]]["name"]
            text = (f"  {line['sku']} {name} x{line['filled']} "
                    f"@ {_money(p['unit'])} = {_money(p['total'])}")
            if line["backorder"] > 0:
                text += f" (backorder {line['backorder']})"
            block.append(text)
        block.append(f"  subtotal {_money(priced['subtotal'])}")
        block.append(f"  tax {_money(priced['tax'])}")
        block.append(f"  shipping {_money(priced['shipping'])}")
        block.append(f"  total {_money(priced['total'])}")
        backordered = any(line["backorder"] > 0 for line in group)
        block.append("  status PARTIAL" if backordered else "  status COMPLETE")
        blocks.append("\n".join(block))

    if rejected:
        rej = ["REJECTED"]
        for n, reason in rejected:
            rej.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
