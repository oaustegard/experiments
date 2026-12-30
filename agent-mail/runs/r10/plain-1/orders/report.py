from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, alloc_rejected, _stock_left = allocate(lines, stock)
    rejected = list(rejected) + list(alloc_rejected)
    priced, order_totals = price(allocated, catalog)

    by_order = {}
    for line in priced:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        out = [f"ORDER {order_id}"]
        for ln in order_lines:
            name = catalog[ln["sku"]]["name"]
            text = (f"  {ln['sku']} {name} x{ln['filled']} @ {ln['unit']}"
                    f" = {ln['total']}")
            if ln["backorder"] > 0:
                text += f" (backorder {ln['backorder']})"
            out.append(text)
        totals = order_totals[order_id]
        out.append(f"  subtotal {totals['subtotal']}")
        out.append(f"  tax {totals['tax']}")
        out.append(f"  shipping {totals['shipping']}")
        out.append(f"  total {totals['total']}")
        status = "PARTIAL" if any(ln["backorder"] > 0 for ln in order_lines) else "COMPLETE"
        out.append(f"  status {status}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
