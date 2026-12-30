from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return f"{Decimal(value).quantize(Decimal('0.01')):.2f}"


def _render_order(order_id, allocs, catalog):
    """Render one ORDER block. `allocs` are non-rejected lines in input order."""
    filled_lines = [
        {"sku": a["sku"], "filled": a["filled"]} for a in allocs if a["filled"] > 0
    ]
    priced = price_order(filled_lines, catalog)
    priced_iter = iter(priced["lines"])

    out = [f"ORDER {order_id}"]
    partial = False
    for a in allocs:
        entry = catalog[a["sku"]]
        if a["filled"] > 0:
            pl = next(priced_iter)
            unit = _money(pl["unit_price"])
            total = _money(pl["line_total"])
        else:
            unit = _money(Decimal(entry["price"]))
            total = "0.00"
        line = (
            f"  {a['sku']} {entry['name']} x{a['filled']} @ {unit} = {total}"
        )
        if a["backorder"] > 0:
            line += f" (backorder {a['backorder']})"
            partial = True
        out.append(line)

    out.append(f"  subtotal {_money(priced['subtotal'])}")
    out.append(f"  tax {_money(priced['tax'])}")
    out.append(f"  shipping {_money(priced['shipping'])}")
    out.append(f"  total {_money(priced['total'])}")
    out.append("  status PARTIAL" if partial else "  status COMPLETE")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(
        ((int(n), reason) for n, reason in list(parse_rejected) + list(alloc_rejected)),
        key=lambda r: r[0],
    )

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    parts = [_render_order(oid, groups[oid], catalog) for oid in sorted(groups)]

    if rejected:
        block = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        parts.append("\n".join(block))

    if not parts:
        return "NO ORDERS"
    return "\n\n".join(parts)
