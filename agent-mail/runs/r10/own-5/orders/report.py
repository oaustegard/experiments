"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_lines, summarize


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)

    rejected = sorted(
        [(n, reason) for n, reason in list(parse_rejected) + list(alloc_rejected)],
        key=lambda r: r[0],
    )

    priced = price_lines(allocated, catalog)

    # Group priced lines by order, keeping input order within each order.
    groups = {}
    for alloc, pl in zip(allocated, priced):
        order_id = alloc["order"]
        groups.setdefault(order_id, []).append((alloc, pl))

    blocks = []
    for order_id in sorted(groups):
        entries = groups[order_id]
        if not entries:
            continue

        totals = summarize([pl["total"] for _, pl in entries])
        partial = any(alloc.get("backorder", 0) > 0 for alloc, _ in entries)

        out = [f"ORDER {order_id}"]
        for alloc, pl in entries:
            name = catalog[alloc["sku"]]["name"]
            line = (
                f"  {alloc['sku']} {name} x{alloc['filled']} "
                f"@ {pl['unit']} = {pl['total']}"
            )
            if alloc.get("backorder", 0) > 0:
                line += f" (backorder {alloc['backorder']})"
            out.append(line)
        out.append(f"  subtotal {totals['subtotal']}")
        out.append(f"  tax {totals['tax']}")
        out.append(f"  shipping {totals['shipping']}")
        out.append(f"  total {totals['total']}")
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
