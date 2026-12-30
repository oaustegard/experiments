from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)
    allocated, rej_alloc = allocate(lines, stock)
    rejected = sorted(list(rej_parse) + list(rej_alloc), key=lambda r: r[0])

    groups = {}
    for a in allocated:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(groups):
        ls = groups[oid]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in ls], catalog
        )
        out = ["ORDER " + oid]
        for a, p in zip(ls, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            line = (
                f"  {a['sku']} {name} x{a['filled']}"
                f" @ {p['unit_price']} = {p['total']}"
            )
            if a["backorder"] > 0:
                line += f" (backorder {a['backorder']})"
            out.append(line)
        out.append(f"  subtotal {priced['subtotal']}")
        out.append(f"  tax {priced['tax']}")
        out.append(f"  shipping {priced['shipping']}")
        out.append(f"  total {priced['total']}")
        partial = any(a["backorder"] > 0 for a in ls)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
