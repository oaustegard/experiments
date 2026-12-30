from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order, unit_price

_CENT = Decimal("0.01")


def _money(value):
    return format(Decimal(value).quantize(_CENT, rounding=ROUND_HALF_UP), "f")


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    rejected = list(rejected)

    known = []
    for ln in lines:
        if ln["sku"] in catalog:
            known.append(ln)
        else:
            rejected.append((ln["n"], "unknown sku"))

    allocated, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)

    groups = {}
    for ln in allocated:
        groups.setdefault(ln["order"], []).append(ln)

    blocks = []
    for order_id in sorted(groups):
        group = groups[order_id]
        priced = price_order(
            [{"sku": ln["sku"], "filled": ln["filled"]} for ln in group],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for ln, line_total in zip(group, priced["line_totals"]):
            entry = catalog[ln["sku"]]
            text = (
                f"  {ln['sku']} {entry['name']} x{ln['filled']} "
                f"@ {_money(unit_price(ln['sku'], catalog))} = {_money(line_total)}"
            )
            if ln["backorder"] > 0:
                text += f" (backorder {ln['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(ln["backorder"] > 0 for ln in group)
        out.append(f"  status {'PARTIAL' if partial else 'COMPLETE'}")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
