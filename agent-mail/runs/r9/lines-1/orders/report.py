from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)
    allocs, rej_alloc = allocate(lines, dict(stock))

    rejected = sorted(list(rej_parse) + list(rej_alloc), key=lambda r: r[0])

    grouped = {}
    for a in allocs:
        grouped.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(grouped):
        order_lines = grouped[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        backordered = False
        for a, pl in zip(order_lines, priced["lines"]):
            sku = a["sku"]
            name = catalog[sku]["name"]
            text = (f"  {sku} {name} x{pl['filled']} @ {pl['unit']} = {pl['total']}")
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                backordered = True
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        out.append("  status PARTIAL" if backordered else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
