"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value) -> str:
    return f"{Decimal(value):.2f}"


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    # Group allocated lines by order, keeping input order within each order.
    by_order: dict[str, list[dict]] = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks: list[str] = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        priced_lines = priced["lines"]
        out = [f"ORDER {order_id}"]
        for a, p in zip(order_lines, priced_lines):
            name = catalog[a["sku"]]["name"]
            line = (
                f"  {a['sku']} {name} x{a['filled']} @ {_money(p['unit'])}"
                f" = {_money(p['total'])}"
            )
            if a["backorder"] > 0:
                line += f" (backorder {a['backorder']})"
            out.append(line)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(a["backorder"] > 0 for a in order_lines)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    rejected = sorted(
        list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0]
    )
    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
