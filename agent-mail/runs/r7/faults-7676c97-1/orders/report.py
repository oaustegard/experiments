from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order, price_line


def _money(value):
    return format(Decimal(value).quantize(Decimal("0.01")), ".2f")


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Unknown skus are rejected here, since only this module holds the catalog.
    known = []
    unknown = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            unknown.append((line["n"], "unknown sku"))

    allocs, inv_rejected = allocate(known, stock)
    rejected = sorted(list(rejected) + unknown + list(inv_rejected), key=lambda r: r[0])

    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        rows = by_order[order_id]
        priced_input = [
            {"sku": a["sku"], "filled": a["filled"]} for a in rows if a["filled"] > 0
        ]
        priced = price_order(priced_input, catalog)
        priced_lines = iter(priced["lines"])

        out = [f"ORDER {order_id}"]
        for a in rows:
            name = catalog[a["sku"]]["name"]
            if a["filled"] > 0:
                pl = next(priced_lines)
                unit = pl["unit"]
                total = pl["total"]
            else:
                unit = price_line(a["sku"], 1, catalog)
                total = Decimal("0")
            text = (
                f"  {a['sku']} {name} x{a['filled']} @ {_money(unit)} = {_money(total)}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)

        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(a["backorder"] > 0 for a in rows)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
