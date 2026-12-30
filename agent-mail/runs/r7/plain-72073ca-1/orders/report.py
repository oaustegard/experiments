from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)
    allocs, rej_alloc = allocate(lines, dict(stock))
    rejected = sorted(list(rej_parse) + list(rej_alloc), key=lambda r: r[0])

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(groups):
        ls = groups[oid]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in ls], catalog
        )
        out = [f"ORDER {oid}"]
        for a, pl in zip(ls, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            row = (
                f"  {a['sku']} {name} x{a['filled']}"
                f" @ {pl['unit']:.2f} = {pl['total']:.2f}"
            )
            if a["backorder"] > 0:
                row += f" (backorder {a['backorder']})"
            out.append(row)
        out.append(f"  subtotal {priced['subtotal']:.2f}")
        out.append(f"  tax {priced['tax']:.2f}")
        out.append(f"  shipping {priced['shipping']:.2f}")
        out.append(f"  total {priced['total']:.2f}")
        partial = any(a["backorder"] > 0 for a in ls)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rows = ["REJECTED"]
        rows += [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rows))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
