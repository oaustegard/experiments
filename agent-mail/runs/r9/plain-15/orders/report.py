"""Entry point: run the order pipeline and render the invoice text."""
from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import FREE_PREFIX, price_line, price_order

CENT = Decimal("0.01")


def _money(amount):
    return Decimal(amount).quantize(CENT, rounding=ROUND_HALF_UP).__format__(".2f")


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, dict(stock))
    rejected = list(rejected) + list(alloc_rejected)

    # group allocated lines by order, in input order
    by_order = {}
    for a in sorted(allocs, key=lambda a: a["n"]):
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        group = by_order[order_id]
        if not group:
            continue
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in group], catalog
        )
        out = [f"ORDER {order_id}"]
        any_backorder = False
        for a in group:
            sku = a["sku"]
            name = catalog[sku]["name"]
            unit_amount = Decimal(0) if sku.startswith(FREE_PREFIX) else Decimal(catalog[sku]["price"])
            unit = _money(unit_amount)
            total = _money(price_line(sku, a["filled"], catalog))
            text = f"  {sku} {name} x{a['filled']} @ {unit} = {total}"
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
                any_backorder = True
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        out.append("  status PARTIAL" if any_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
