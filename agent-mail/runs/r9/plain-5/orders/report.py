"""Entry point: run the order pipeline and render the invoice text."""

from orders import parser, inventory, pricing


def process(orders_csv, catalog, stock):
    lines, rej_parse = parser.parse(orders_csv)
    alloc, rej_alloc = inventory.allocate(lines, stock)

    rejected = sorted(list(rej_parse) + list(rej_alloc), key=lambda r: r[0])

    priced = pricing.price_lines(alloc, catalog)
    totals = pricing.order_totals(priced)

    by_order = {}
    for p in priced:
        by_order.setdefault(p["order"], []).append(p)

    blocks = []
    for oid in sorted(by_order):
        out = [f"ORDER {oid}"]
        status = "COMPLETE"
        for p in by_order[oid]:
            text = f"  {p['sku']} {p['name']} x{p['filled']} @ {p['unit']} = {p['total']}"
            if p["backorder"] > 0:
                text += f" (backorder {p['backorder']})"
                status = "PARTIAL"
            out.append(text)
        t = totals[oid]
        out.append(f"  subtotal {t['subtotal']}")
        out.append(f"  tax {t['tax']}")
        out.append(f"  shipping {t['shipping']}")
        out.append(f"  total {t['total']}")
        out.append(f"  status {status}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
