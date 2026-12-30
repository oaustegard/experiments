"""Entry point: run the order pipeline and render the invoice text.

process(orders_csv:str, catalog:dict, stock:dict) -> str
"""

from decimal import Decimal, ROUND_HALF_UP

from .parser import parse
from .inventory import allocate
from .pricing import line_total, price_order


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return "0.00"
    return catalog[sku]["price"]


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    accepted = []
    for line in lines:
        if line["sku"] in catalog:
            accepted.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(accepted, stock)
    rejected = list(rejected) + list(alloc_rejected)

    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = [
            {"sku": a["sku"], "filled": a["filled"],
             "price": _unit_price(a["sku"], catalog)}
            for a in order_lines
        ]
        totals = price_order(priced)

        out = [f"ORDER {order_id}"]
        any_backorder = False
        for a, p in zip(order_lines, priced):
            name = catalog[a["sku"]]["name"]
            unit = p["price"]
            total = line_total(unit, a["filled"])
            text = (f"  {a['sku']} {name} x{a['filled']} @ {_money(unit)} "
                    f"= {_money(total)}")
            if a["backorder"] > 0:
                any_backorder = True
                text += f" (backorder {a['backorder']})"
            out.append(text)

        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        out.append("  status PARTIAL" if any_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
