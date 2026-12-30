from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value) -> str:
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, dict(stock))

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    # Group allocated lines by order, keeping input order within each order.
    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = price_order(order_lines, catalog)

        out = [f"ORDER {order_id}"]
        for src, pl in zip(order_lines, priced["lines"]):
            name = catalog[src["sku"]]["name"]
            text = (
                f"  {src['sku']} {name} x{src['filled']} "
                f"@ {_money(pl['unit'])} = {_money(pl['total'])}"
            )
            if src["backorder"] > 0:
                text += f" (backorder {src['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(src["backorder"] > 0 for src in order_lines)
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
