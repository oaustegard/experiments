from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_orders


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocations, rejected_stock = allocate(lines, stock)
    rejected = sorted(list(rejected_parse) + list(rejected_stock), key=lambda r: r[0])

    priced = price_orders(allocations, catalog)
    backorder = {a["n"]: a["backorder"] for a in allocations}

    blocks = []
    for order in sorted(priced, key=lambda o: o["order"]):
        if not order["lines"]:
            continue
        out = [f"ORDER {order['order']}"]
        partial = False
        for ln in order["lines"]:
            sku = ln["sku"]
            name = catalog.get(sku, {}).get("name", sku)
            bo = backorder.get(ln["n"], 0)
            if bo > 0:
                partial = True
            text = (f"  {sku} {name} x{ln['filled']} @ {ln['unit']:.2f}"
                    f" = {ln['line_total']:.2f}")
            if bo > 0:
                text += f" (backorder {bo})"
            out.append(text)
        out.append(f"  subtotal {order['subtotal']:.2f}")
        out.append(f"  tax {order['tax']:.2f}")
        out.append(f"  shipping {order['shipping']:.2f}")
        out.append(f"  total {order['total']:.2f}")
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        out.extend(f"  line {n}: {reason}" for n, reason in rejected)
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
