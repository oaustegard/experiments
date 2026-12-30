from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)

    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        backordered = False
        for line, p in zip(order_lines, priced["lines"]):
            name = catalog[line["sku"]]["name"]
            text = (f"  {line['sku']} {name} x{line['filled']}"
                    f" @ {p['unit']} = {p['line_total']}")
            if line["backorder"] > 0:
                text += f" (backorder {line['backorder']})"
                backordered = True
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        out.append("  status PARTIAL" if backordered else "  status COMPLETE")
        blocks.append("\n".join(out))

    rejected = sorted(list(parse_rejected) + list(alloc_rejected),
                      key=lambda r: r[0])
    if rejected:
        out = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
