"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    by_order = {}
    for alloc in allocs:
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(by_order):
        priced = price_order(by_order[order_id], catalog)
        out = ["ORDER " + order_id]
        partial = False
        for line in priced["lines"]:
            sku = line["sku"]
            name = catalog[sku]["name"]
            # rule o1: GIFT- skus are free, so their unit price is 0.00
            unit = "0.00" if sku.startswith("GIFT-") else _money(catalog[sku]["price"])
            text = "  %s %s x%d @ %s = %s" % (
                sku, name, line["filled"], unit, _money(line["line_total"]))
            if line["backorder"] > 0:
                partial = True
                text += " (backorder %d)" % line["backorder"]
            out.append(text)
        out.append("  subtotal " + _money(priced["subtotal"]))
        out.append("  tax " + _money(priced["tax"]))
        out.append("  shipping " + _money(priced["shipping"]))
        out.append("  total " + _money(priced["total"]))
        # rule o3: status line after total
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej = ["REJECTED"]
        for n, reason in rejected:
            rej.append("  line %d: %s" % (n, reason))
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
