from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_lines


def _money(value):
    return str(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    groups = {}
    for alloc in sorted(allocs, key=lambda a: a["n"]):
        groups.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(groups):
        order_lines = groups[order_id]
        priced = price_lines(order_lines, catalog)
        out = [f"ORDER {order_id}"]
        for alloc, priced_line in zip(order_lines, priced["lines"]):
            sku = alloc["sku"]
            name = catalog[sku]["name"]
            unit = _money(catalog[sku]["price"])
            row = (
                f"  {sku} {name} x{alloc['filled']} @ {unit} "
                f"= {_money(priced_line['line_total'])}"
            )
            if alloc["backorder"] > 0:
                row += f" (backorder {alloc['backorder']})"
            out.append(row)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        if any(a["backorder"] > 0 for a in order_lines):
            out.append("  status PARTIAL")
        else:
            out.append("  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in rejected:
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
