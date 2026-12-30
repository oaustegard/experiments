from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import unit_price, line_total, price_order


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    by_order = {}
    for alloc in sorted(allocs, key=lambda a: a["n"]):
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        out = [f"ORDER {order_id}"]
        totals = []
        backordered = False
        for a in order_lines:
            lt = line_total(a["sku"], a["filled"], catalog)
            totals.append(lt)
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} "
                f"@ {_money(unit_price(a['sku'], catalog))} = {_money(lt)}"
            )
            if a["backorder"] > 0:
                backordered = True
                text += f" (backorder {a['backorder']})"
            out.append(text)
        summary = price_order(totals)
        out.append(f"  subtotal {_money(summary['subtotal'])}")
        out.append(f"  tax {_money(summary['tax'])}")
        out.append(f"  shipping {_money(summary['shipping'])}")
        out.append(f"  total {_money(summary['total'])}")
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
