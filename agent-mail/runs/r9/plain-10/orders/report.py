from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _money(value):
    return f"{Decimal(str(value)):.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocs, rejected_stock = allocate(lines, stock)
    rejected = sorted(list(rejected) + list(rejected_stock), key=lambda r: r[0])

    # parser merges by (order, sku), so this key is unique per line
    backorder = {(a["order"], a["sku"]): a["backorder"] for a in allocs}
    partial = {a["order"] for a in allocs if a["backorder"] > 0}

    priced_orders = price(
        [{"order": a["order"], "sku": a["sku"], "filled": a["filled"]}
         for a in sorted(allocs, key=lambda a: a["n"])],
        catalog,
    )

    blocks = []
    for po in sorted(priced_orders, key=lambda o: o["order"]):
        oid = po["order"]
        out = [f"ORDER {oid}"]
        for ln in po["lines"]:
            text = (
                f"  {ln['sku']} {ln['name']} x{ln['filled']} "
                f"@ {_money(ln['unit_price'])} = {_money(ln['line_total'])}"
            )
            bo = backorder[(oid, ln["sku"])]
            if bo > 0:
                text += f" (backorder {bo})"
            out.append(text)
        out.append(f"  subtotal {_money(po['subtotal'])}")
        out.append(f"  tax {_money(po['tax'])}")
        out.append(f"  shipping {_money(po['shipping'])}")
        out.append(f"  total {_money(po['total'])}")
        out.append(f"  status {'PARTIAL' if oid in partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
