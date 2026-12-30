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

    grouped = {}
    for line in allocs:
        grouped.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(grouped):
        order_lines = grouped[order_id]
        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        out = ["ORDER " + order_id]
        partial = False
        for line, total in zip(order_lines, priced["line_totals"]):
            sku = line["sku"]
            name = catalog[sku]["name"]
            price = _money(catalog[sku]["price"])
            text = "  %s %s x%d @ %s = %s" % (
                sku, name, line["filled"], price, _money(total),
            )
            if line["backorder"] > 0:
                partial = True
                text += " (backorder %d)" % line["backorder"]
            out.append(text)
        out.append("  subtotal " + _money(priced["subtotal"]))
        out.append("  tax " + _money(priced["tax"]))
        out.append("  shipping " + _money(priced["shipping"]))
        out.append("  total " + _money(priced["total"]))
        out.append("  status " + ("PARTIAL" if partial else "COMPLETE"))
        blocks.append("\n".join(out))

    if rejected:
        rej = ["REJECTED"]
        for n, reason in rejected:
            rej.append("  line %d: %s" % (n, reason))
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
