from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import line_total, price_order, unit_price


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, stock_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(stock_rejected), key=lambda r: r[0])

    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        out = [f"ORDER {order_id}"]
        totals = []
        partial = False
        for line in order_lines:
            sku = line["sku"]
            filled = line["filled"]
            backorder = line["backorder"]
            total = line_total(sku, filled, catalog)
            totals.append(total)
            unit = _money(unit_price(sku, catalog))
            text = (
                f"  {sku} {catalog[sku]['name']} x{filled} @ {unit} = {_money(total)}"
            )
            if backorder > 0:
                text += f" (backorder {backorder})"
                partial = True
            out.append(text)
        priced = price_order(totals)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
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
