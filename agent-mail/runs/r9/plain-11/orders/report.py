from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)
    rejected = list(rejected) + list(alloc_rejected)

    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for oid in sorted(by_order):
        group = by_order[oid]
        priced = price_order(group, catalog)
        out = ["ORDER " + oid]
        for a, pl in zip(group, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = "  {} {} x{} @ {} = {}".format(
                a["sku"], name, a["filled"], pl["unit"], pl["line_total"])
            if a["backorder"] > 0:
                text += " (backorder {})".format(a["backorder"])
            out.append(text)
        out.append("  subtotal " + priced["subtotal"])
        out.append("  tax " + priced["tax"])
        out.append("  shipping " + priced["shipping"])
        out.append("  total " + priced["total"])
        partial = any(a["backorder"] > 0 for a in group)
        out.append("  status " + ("PARTIAL" if partial else "COMPLETE"))
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append("  line {}: {}".format(n, reason))
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
