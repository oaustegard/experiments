from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        group = groups[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in group], catalog
        )
        subtotal = priced["subtotal"]
        tax = priced["tax"]
        shipping = priced["shipping"]
        total = priced["total"]
        out = [f"ORDER {order_id}"]
        for a, p in zip(group, priced["lines"]):
            line = (
                f"  {p['sku']} {p['name']} x{a['filled']} @ {p['unit_price']}"
                f" = {p['line_total']}"
            )
            if a["backorder"] > 0:
                line += f" (backorder {a['backorder']})"
            out.append(line)
        out.append(f"  subtotal {subtotal}")
        out.append(f"  tax {tax}")
        out.append(f"  shipping {shipping}")
        out.append(f"  total {total}")
        partial = any(a["backorder"] > 0 for a in group)
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
