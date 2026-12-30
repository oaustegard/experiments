from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _money(x):
    return str(Decimal(x).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv, catalog, stock):
    lines, rej_parse = parse(orders_csv)
    allocated, rej_alloc = allocate(lines, stock)

    rejected = sorted(
        [(r[0], r[1]) for r in list(rej_parse) + list(rej_alloc)],
        key=lambda r: r[0],
    )

    priced_orders = price(allocated, catalog)
    backorder_by_key = {(l["order"], l["sku"]): l["backorder"] for l in allocated}
    priced_orders = sorted(priced_orders, key=lambda o: o["order"])

    blocks = []
    for po in priced_orders:
        order_id = po["order"]
        out = [f"ORDER {order_id}"]
        backorders = []
        for p in po["lines"]:
            b = backorder_by_key[(order_id, p["sku"])]
            backorders.append(b)
            text = (
                f"  {p['sku']} {p['name']} x{p['qty']} "
                f"@ {_money(p['unit'])} = {_money(p['total'])}"
            )
            if b > 0:
                text += f" (backorder {b})"
            out.append(text)
        out.append(f"  subtotal {_money(po['subtotal'])}")
        out.append(f"  tax {_money(po['tax'])}")
        out.append(f"  shipping {_money(po['shipping'])}")
        out.append(f"  total {_money(po['total'])}")
        out.append("  status PARTIAL" if any(b > 0 for b in backorders) else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"] + [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
