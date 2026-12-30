from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _money(value):
    return f"{Decimal(str(value)):.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)
    rejected = [(r[0], r[1]) for r in list(rejected) + list(alloc_rejected)]

    by_order = {}
    for ln in allocated:
        by_order.setdefault(ln["order"], []).append(ln)

    blocks = []
    for oid in sorted(by_order):
        ls = by_order[oid]
        priced_input = [
            {
                "sku": ln["sku"],
                "filled": ln["filled"],
                "unit_price": catalog[ln["sku"]]["price"],
            }
            for ln in ls
        ]
        p = price(priced_input)
        out = [f"ORDER {oid}"]
        for ln, line_total in zip(ls, p["line_totals"]):
            entry = catalog[ln["sku"]]
            unit = "0.00" if ln["sku"].startswith("GIFT-") else entry["price"]
            text = (
                f"  {ln['sku']} {entry['name']} x{ln['filled']} "
                f"@ {_money(unit)} = {_money(line_total)}"
            )
            if ln["backorder"] > 0:
                text += f" (backorder {ln['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(p['subtotal'])}")
        out.append(f"  tax {_money(p['tax'])}")
        out.append(f"  shipping {_money(p['shipping'])}")
        out.append(f"  total {_money(p['total'])}")
        partial = any(ln["backorder"] > 0 for ln in ls)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
