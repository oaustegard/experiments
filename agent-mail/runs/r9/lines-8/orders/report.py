"""Entry point: run the order pipeline and render the invoice text.

Contract:
    process(orders_csv:str, catalog:dict[sku -> {name:str, price:str}], stock:dict[sku -> int]) -> str
"""
from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocations, alloc_rejected = allocate(lines, stock)
    rejected = list(rejected) + list(alloc_rejected)
    priced, totals = price(allocations, catalog)

    by_order = {}
    for line in priced:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        t = totals[order_id]
        out = [f"ORDER {order_id}"]
        for line in order_lines:
            name = catalog[line["sku"]]["name"]
            text = (f"  {line['sku']} {name} x{line['filled']}"
                    f" @ {line['unit']} = {line['total']}")
            if line["backorder"] > 0:
                text += f" (backorder {line['backorder']})"
            out.append(text)
        out.append(f"  subtotal {t['subtotal']}")
        out.append(f"  tax {t['tax']}")
        out.append(f"  shipping {t['shipping']}")
        out.append(f"  total {t['total']}")
        partial = any(line["backorder"] > 0 for line in order_lines)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
