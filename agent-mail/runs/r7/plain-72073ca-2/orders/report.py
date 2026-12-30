from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)
    allocs, rej_alloc = allocate(lines, stock)

    rejected = sorted(list(rej_parse) + list(rej_alloc), key=lambda r: r[0])

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(groups):
        ls = groups[oid]
        priced = price(
            [{"sku": a["sku"], "filled": a["filled"]} for a in ls], catalog
        )
        plines = priced["lines"]
        out = ["ORDER " + oid]
        partial = False
        for a, p in zip(ls, plines):
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} @ {p['unit_price']}"
                f" = {p['line_total']}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                partial = True
            out.append(text)
        out.append("  subtotal " + priced["subtotal"])
        out.append("  tax " + priced["tax"])
        out.append("  shipping " + priced["shipping"])
        out.append("  total " + priced["total"])
        out.append("  status " + ("PARTIAL" if partial else "COMPLETE"))
        blocks.append("\n".join(out))

    if rejected:
        rb = ["REJECTED"]
        for n, reason in rejected:
            rb.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rb))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
