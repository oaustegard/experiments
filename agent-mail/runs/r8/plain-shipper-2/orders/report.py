"""Entry point: run the order pipeline and render the invoice text.

Contract:
    process(orders_csv:str, catalog:dict[sku:str -> {name:str, price:str}],
            stock:dict[sku:str -> int]) -> str
"""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import line_total, order_totals

CENT = Decimal("0.01")


def _money(amount):
    return str(Decimal(amount).quantize(CENT, rounding=ROUND_HALF_UP).quantize(CENT))


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocs, alloc_rejected = allocate(lines, stock)
    rejected = sorted(parse_rejected + alloc_rejected, key=lambda r: r[0])

    by_order = {}
    for alloc in allocs:
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(by_order):
        rows = by_order[order_id]
        out = [f"ORDER {order_id}"]
        for row in rows:
            sku = row["sku"]
            entry = catalog[sku]
            total = _money(line_total(sku, row["filled"], catalog))
            backorder = f" (backorder {row['backorder']})" if row["backorder"] > 0 else ""
            out.append(
                f"  {sku} {entry['name']} x{row['filled']} @ {_money(entry['price'])} = {total}{backorder}"
            )
        totals = order_totals(
            [{"sku": r["sku"], "filled": r["filled"]} for r in rows], catalog
        )
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        partial = any(r["backorder"] > 0 for r in rows)
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
