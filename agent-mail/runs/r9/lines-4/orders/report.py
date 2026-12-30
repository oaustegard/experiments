from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_orders


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, rejected_alloc = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(rejected_alloc), key=lambda r: r[0])

    groups = {}
    for a in allocated:
        groups.setdefault(a["order"], []).append(a)

    priced_orders = {o["order"]: o for o in price_orders(allocated, catalog)}

    blocks = []
    for order_id in sorted(groups):
        ls = groups[order_id]
        priced = priced_orders[order_id]
        out = [f"ORDER {order_id}"]
        partial = False
        for a, p in zip(ls, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = f"  {a['sku']} {name} x{a['filled']} @ {p['unit']} = {p['total']}"
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                partial = True
            out.append(text)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
