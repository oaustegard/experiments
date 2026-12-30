from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_lines, price_order

_CENT = Decimal("0.01")


def _money(value):
    d = value if isinstance(value, Decimal) else Decimal(str(value))
    return format(d.quantize(_CENT, rounding=ROUND_HALF_UP), "f")


def process(orders_csv, catalog, stock):
    parsed_lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(parsed_lines, stock)
    priced = price_lines(allocated, catalog)
    backorder_by_n = {line["n"]: line["backorder"] for line in allocated}
    for line in priced:
        line["backorder"] = backorder_by_n.get(line["n"], 0)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    # group priced lines by order (keep input order within an order)
    groups = {}
    for line in priced:
        groups.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(groups):
        order_lines = groups[order_id]
        if not order_lines:
            continue
        out = [f"ORDER {order_id}"]
        backordered = False
        for line in order_lines:
            sku = line["sku"]
            name = catalog[sku]["name"]
            filled = line["filled"]
            backorder = line.get("backorder", 0) or 0
            if backorder > 0:
                backordered = True
            text = (f"  {sku} {name} x{filled} @ {_money(line['unit'])} "
                    f"= {_money(line['total'])}")
            if backorder > 0:
                text += f" (backorder {backorder})"
            out.append(text)
        totals = price_order(order_lines)
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        out.append("  status PARTIAL" if backordered else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
