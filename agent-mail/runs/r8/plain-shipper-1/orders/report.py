from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order, unit_price


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)
    allocs, rej_alloc = allocate(lines, stock)
    rejected = sorted(list(rej_parse) + list(rej_alloc), key=lambda r: r[0])

    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        group = by_order[order_id]
        priced = price_order(group, catalog)
        block = [f"ORDER {order_id}"]
        for a, line_total in zip(group, priced["line_totals"]):
            item = catalog[a["sku"]]
            text = (
                f"  {a['sku']} {item['name']} x{a['filled']} "
                f"@ {_money(unit_price(a['sku'], catalog))} = {_money(line_total)}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            block.append(text)
        block.append(f"  subtotal {_money(priced['subtotal'])}")
        block.append(f"  tax {_money(priced['tax'])}")
        block.append(f"  shipping {_money(priced['shipping'])}")
        block.append(f"  total {_money(priced['total'])}")
        partial = any(a["backorder"] > 0 for a in group)
        block.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(block))

    if rejected:
        rej_block = ["REJECTED"]
        for n, reason in rejected:
            rej_block.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_block))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
