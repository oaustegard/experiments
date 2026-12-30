from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order


def _money(x):
    q = Decimal(x).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return format(q, "f")


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        rows = groups[order_id]
        totals = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in rows], catalog
        )
        out = [f"ORDER {order_id}"]
        for a, line_total in zip(rows, totals["line_totals"]):
            name = catalog[a["sku"]]["name"]
            unit = _money(price_line(a["sku"], 1, catalog))
            text = (
                f"  {a['sku']} {name} x{a['filled']} @ {unit} "
                f"= {_money(line_total)}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        if any(a["backorder"] > 0 for a in rows):
            out.append("  status PARTIAL")
        else:
            out.append("  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
