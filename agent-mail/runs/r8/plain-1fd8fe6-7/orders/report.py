from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _money(value):
    return f"{Decimal(value):.2f}"


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, dict(stock))

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    # group allocated lines by order, preserving input order within each order
    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced, totals = price(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for src, p in zip(order_lines, priced):
            name = catalog[p["sku"]]["name"]
            text = (
                f"  {p['sku']} {name} x{p['filled']} @ "
                f"{_money(p['unit_price'])} = {_money(p['line_total'])}"
            )
            if src["backorder"] > 0:
                text += f" (backorder {src['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        partial = any(l["backorder"] > 0 for l in order_lines)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
