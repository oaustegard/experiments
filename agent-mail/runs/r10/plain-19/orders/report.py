"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Lines for SKUs missing from the catalog cannot be priced; reject them
    # before allocation so they never consume stock.
    priceable = []
    for line in lines:
        if line["sku"] in catalog:
            priceable.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(priceable, stock)
    rejected = list(rejected) + list(alloc_rejected)

    # Group allocated lines by order, keeping input order within each order.
    by_order = {}
    for alloc in sorted(allocs, key=lambda a: a["n"]):
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(by_order):
        order_allocs = by_order[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_allocs],
            catalog,
        )
        out = ["ORDER " + order_id]
        partial = False
        for alloc, pline in zip(order_allocs, priced["lines"]):
            sku = alloc["sku"]
            name = catalog[sku]["name"]
            text = "  %s %s x%d @ %s = %s" % (
                sku, name, alloc["filled"], pline["unit"], pline["total"])
            if alloc["backorder"] > 0:
                text += " (backorder %d)" % alloc["backorder"]
                partial = True
            out.append(text)
        out.append("  subtotal " + priced["subtotal"])
        out.append("  tax " + priced["tax"])
        out.append("  shipping " + priced["shipping"])
        out.append("  total " + priced["total"])
        out.append("  status " + ("PARTIAL" if partial else "COMPLETE"))
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append("  line %d: %s" % (n, reason))
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
