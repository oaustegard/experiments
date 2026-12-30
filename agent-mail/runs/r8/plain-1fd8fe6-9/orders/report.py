"""Entry point: run the order pipeline and render the invoice text."""
from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_lines, order_totals


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv, catalog)
    allocated, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])
    priced = price_lines(allocated, catalog)

    groups = {}
    for line in priced:
        groups.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(groups):
        order_lines = groups[order_id]
        out = [f"ORDER {order_id}"]
        for line in order_lines:
            name = catalog[line["sku"]]["name"]
            text = (f"  {line['sku']} {name} x{line['filled']}"
                    f" @ {line['unit']} = {line['total']}")
            if line["backorder"] > 0:
                text += f" (backorder {line['backorder']})"
            out.append(text)
        subtotal, tax, shipping, total = order_totals([l["total"] for l in order_lines])
        out.append(f"  subtotal {subtotal}")
        out.append(f"  tax {tax}")
        out.append(f"  shipping {shipping}")
        out.append(f"  total {total}")
        partial = any(l["backorder"] > 0 for l in order_lines)
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
