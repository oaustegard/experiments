from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    parsed_lines, parse_rejected = parse(orders_csv)
    alloc_lines, alloc_rejected = allocate(parsed_lines, stock)

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])

    # group allocated lines by order, preserving input order within each order
    orders = {}
    for line in alloc_lines:
        orders.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(orders):
        out = [f"ORDER {order_id}"]
        line_totals = []
        partial = False
        for line in orders[order_id]:
            sku = line["sku"]
            filled = line["filled"]
            backorder = line["backorder"]
            total = price_line(sku, filled, catalog)
            line_totals.append(total)
            name = catalog[sku]["name"]
            # rule o1: GIFT- skus are free, so their unit price shows as 0.00
            if sku.startswith("GIFT-"):
                unit = "0.00"
            else:
                unit = _money(Decimal(catalog[sku]["price"]))
            text = f"  {sku} {name} x{filled} @ {unit} = {_money(total)}"
            if backorder > 0:
                text += f" (backorder {backorder})"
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
