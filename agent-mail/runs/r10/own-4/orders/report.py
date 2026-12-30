from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return format(Decimal(value).quantize(Decimal("0.01")), ".2f")


def process(orders_csv, catalog, stock):
    lines, rejected_parse = parse(orders_csv)
    allocs, rejected_alloc = allocate(lines, dict(stock))

    rejected = sorted(
        list(rejected_parse) + list(rejected_alloc),
        key=lambda r: r[0],
    )

    # group allocated lines by order, keeping input order within each order
    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        group = groups[order_id]
        priced = price_order(group, catalog)
        out = [f"ORDER {order_id}"]
        for a, pl in zip(group, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} @ "
                f"{_money(pl['unit'])} = {_money(pl['total'])}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        has_backorder = any(a["backorder"] > 0 for a in group)
        out.append("  status PARTIAL" if has_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
