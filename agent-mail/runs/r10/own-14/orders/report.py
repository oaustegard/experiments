from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = []
        out = [f"ORDER {order_id}"]
        partial = False
        for line in order_lines:
            p = price_line(line["sku"], line["filled"], catalog)
            priced.append(p)
            text = f"  {line['sku']} {p['name']} x{line['filled']} @ {p['unit']} = {p['total']}"
            if line["backorder"] > 0:
                partial = True
                text += f" (backorder {line['backorder']})"
            out.append(text)
        totals = price_order(priced)
        out.append(f"  subtotal {totals['subtotal']}")
        out.append(f"  tax {totals['tax']}")
        out.append(f"  shipping {totals['shipping']}")
        out.append(f"  total {totals['total']}")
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
