"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_orders


def _money(value):
    return f"{value:.2f}"


def process(orders_csv, catalog, stock):
    """Return the invoice text for the CSV orders, catalog and stock."""
    lines, rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    priced = price_orders(allocs, catalog)
    alloc_by_n = {a["n"]: a for a in allocs}

    blocks = []
    for order_id in sorted(priced):
        info = priced[order_id]
        if not info["lines"]:
            continue
        out = [f"ORDER {order_id}"]
        for line in info["lines"]:
            alloc = alloc_by_n[line["n"]]
            name = catalog[line["sku"]]["name"]
            text = (
                f"  {line['sku']} {name} x{line['filled']} "
                f"@ {_money(line['unit_price'])} = {_money(line['line_total'])}"
            )
            if alloc["backorder"] > 0:
                text += f" (backorder {alloc['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(info['subtotal'])}")
        out.append(f"  tax {_money(info['tax'])}")
        out.append(f"  shipping {_money(info['shipping'])}")
        out.append(f"  total {_money(info['total'])}")
        any_backorder = any(
            alloc_by_n[line["n"]]["backorder"] > 0 for line in info["lines"]
        )
        out.append("  status PARTIAL" if any_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
