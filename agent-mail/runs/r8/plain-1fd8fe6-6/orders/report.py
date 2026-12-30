"""Entry point: run the pipeline and render the invoice text."""

from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order, CENT


def _money(value: Decimal) -> str:
    return str(Decimal(value).quantize(CENT))


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, dict(stock))

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    by_order = {}
    for a in sorted(allocs, key=lambda a: a["n"]):
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        out = [f"ORDER {order_id}"]
        line_totals = []
        partial = False
        for a in order_lines:
            sku = a["sku"]
            item = catalog.get(sku, {})
            name = item.get("name", sku)
            unit = item.get("price", "0.00")
            if sku.startswith("GIFT-"):
                unit = "0.00"  # free sku: unit price is 0.00 whatever the catalog says
            total = price_line(sku, a["filled"], unit)
            line_totals.append(total)
            text = (
                f"  {sku} {name} x{a['filled']} @ {_money(Decimal(unit))}"
                f" = {_money(total)}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                partial = True
            out.append(text)
        totals = price_order(line_totals)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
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
