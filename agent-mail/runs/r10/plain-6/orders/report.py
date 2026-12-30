from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return f"{Decimal(value).quantize(Decimal('0.01')):.2f}"


def _order_block(order_id, lines, catalog):
    priced = price_order(
        [{"sku": l["sku"], "filled": l["filled"]} for l in lines], catalog
    )
    priced_lines = priced["lines"]

    out = [f"ORDER {order_id}"]
    any_backorder = False
    for line, p in zip(lines, priced_lines):
        name = catalog[line["sku"]]["name"]
        text = (
            f"  {line['sku']} {name} x{line['filled']} "
            f"@ {_money(p['unit_price'])} = {_money(p['line_total'])}"
        )
        if line["backorder"] > 0:
            any_backorder = True
            text += f" (backorder {line['backorder']})"
        out.append(text)

    out.append(f"  subtotal {_money(priced['subtotal'])}")
    out.append(f"  tax {_money(priced['tax'])}")
    out.append(f"  shipping {_money(priced['shipping'])}")
    out.append(f"  total {_money(priced['total'])}")
    out.append("  status PARTIAL" if any_backorder else "  status COMPLETE")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)

    rejected = list(parse_rejected) + list(alloc_rejected)

    grouped = {}
    for line in allocated:
        grouped.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(grouped):
        blocks.append(_order_block(order_id, grouped[order_id], catalog))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
