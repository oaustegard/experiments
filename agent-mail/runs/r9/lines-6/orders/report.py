"""Entry point: run the order pipeline and render the invoice text."""
from collections import defaultdict
from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order


def _money(value) -> str:
    return f"{Decimal(value).quantize(Decimal('0.01')):.2f}"


def _order_block(order_id, group, catalog) -> str:
    out = [f"ORDER {order_id}"]
    for ln in group:
        priced = price_line(ln["sku"], ln["filled"], catalog)
        name = catalog[ln["sku"]]["name"]
        text = (
            f"  {ln['sku']} {name} x{ln['filled']} "
            f"@ {_money(priced['unit'])} = {_money(priced['total'])}"
        )
        if ln["backorder"] > 0:
            text += f" (backorder {ln['backorder']})"
        out.append(text)
    totals = price_order(group, catalog)
    out.append(f"  subtotal {_money(totals['subtotal'])}")
    out.append(f"  tax {_money(totals['tax'])}")
    out.append(f"  shipping {_money(totals['shipping'])}")
    out.append(f"  total {_money(totals['total'])}")
    partial = any(ln["backorder"] > 0 for ln in group)
    out.append("  status PARTIAL" if partial else "  status COMPLETE")
    return "\n".join(out)


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, dict(stock))

    groups = defaultdict(list)
    for ln in allocated:
        groups[ln["order"]].append(ln)

    blocks = [_order_block(oid, groups[oid], catalog) for oid in sorted(groups)]

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])
    if rejected:
        rej_lines = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
