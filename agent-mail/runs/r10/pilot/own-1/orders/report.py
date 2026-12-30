"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    """Run parse -> allocate -> price -> render and return the invoice text."""
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = []
    seen = set()
    for item in list(parse_rejected) + list(alloc_rejected):
        if item not in seen:
            seen.add(item)
            rejected.append(item)
    rejected.sort(key=lambda r: r[0])

    by_order = {}
    for alloc in allocs:
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = sorted(by_order[order_id], key=lambda a: a["n"])
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for alloc, pl in zip(order_lines, priced["lines"]):
            name = catalog[alloc["sku"]]["name"]
            text = (
                f"  {alloc['sku']} {name} x{alloc['filled']}"
                f" @ {_money(pl['unit'])} = {_money(pl['total'])}"
            )
            if alloc["backorder"] > 0:
                text += f" (backorder {alloc['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(a["backorder"] > 0 for a in order_lines)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
