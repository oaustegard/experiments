from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return f"{Decimal(value).quantize(Decimal('0.01')):.2f}"


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for a in allocs:
        groups.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(groups):
        order_lines = groups[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for a, p in zip(order_lines, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} "
                f"@ {_money(p['unit'])} = {_money(p['total'])}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        has_backorder = any(a["backorder"] > 0 for a in order_lines)
        out.append("  status PARTIAL" if has_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        blocks.append(
            "\n".join(["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected])
        )

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
