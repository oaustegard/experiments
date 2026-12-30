"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import line_total, price_order


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Unknown SKUs are rejected here, before allocation and pricing.
    known = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(known, stock)
    rejected = list(rejected) + list(alloc_rejected)

    # Group allocated lines by order, preserving input order.
    orders = {}
    for a in allocs:
        orders.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(orders):
        order_lines = orders[order_id]
        if not order_lines:
            continue
        out = ["ORDER " + order_id]
        totals = []
        for a in order_lines:
            sku = a["sku"]
            filled = a["filled"]
            name = catalog[sku]["name"]
            unit = line_total(sku, 1, catalog)
            total = line_total(sku, filled, catalog) if filled > 0 else "0.00"
            totals.append(total)
            text = "  %s %s x%d @ %s = %s" % (sku, name, filled, unit, total)
            if a["backorder"] > 0:
                text += " (backorder %d)" % a["backorder"]
            out.append(text)
        summary = price_order(totals)
        out.append("  subtotal " + summary["subtotal"])
        out.append("  tax " + summary["tax"])
        out.append("  shipping " + summary["shipping"])
        out.append("  total " + summary["total"])
        partial = any(a["backorder"] > 0 for a in order_lines)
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
