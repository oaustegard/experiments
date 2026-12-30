"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value) -> str:
    d = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return f"{d:.2f}"


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, dict(stock))

    rejected = sorted(
        list(parse_rejected) + list(alloc_rejected),
        key=lambda r: r[0],
    )

    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        if not order_lines:
            continue
        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        priced_lines = priced["lines"]

        out = [f"ORDER {order_id}"]
        partial = False
        for src, p in zip(order_lines, priced_lines):
            sku = src["sku"]
            name = catalog[sku]["name"]
            filled = src["filled"]
            backorder = src["backorder"]
            if backorder > 0:
                partial = True
            text = (
                f"  {sku} {name} x{filled} @ {_money(p['unit'])} "
                f"= {_money(p['total'])}"
            )
            if backorder > 0:
                text += f" (backorder {backorder})"
            out.append(text)

        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
