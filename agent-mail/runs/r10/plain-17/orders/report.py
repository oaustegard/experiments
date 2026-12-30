from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return f"{Decimal(value):.2f}"


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)
    allocated, rej_alloc = allocate(lines, stock)

    rejected = sorted(list(rej_parse) + list(rej_alloc), key=lambda r: r[0])

    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        totals = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        backordered = False
        for line, line_total in zip(order_lines, totals["line_totals"]):
            item = catalog[line["sku"]]
            text = (
                f"  {line['sku']} {item['name']} x{line['filled']}"
                f" @ {_money(Decimal(item['price']))} = {_money(line_total)}"
            )
            if line["backorder"] > 0:
                backordered = True
                text += f" (backorder {line['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        out.append("  status PARTIAL" if backordered else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_out = ["REJECTED"]
        for n, reason in rejected:
            rej_out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
