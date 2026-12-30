"""Entry point: run the order pipeline and render the invoice text."""
from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order

CENT = Decimal("0.01")


def _money(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP).__format__(".2f")


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Unknown skus that are not in the catalog cannot be priced; reject them here.
    known = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(known, stock)
    rejected.extend(alloc_rejected)

    # Group accepted allocations by order.
    by_order = {}
    for a in allocs:
        by_order.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]  # already in input (line number) order
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for a, line_total in zip(order_lines, priced["line_totals"]):
            sku = a["sku"]
            name = catalog[sku]["name"]
            unit = Decimal("0.00") if sku.startswith("GIFT-") else Decimal(catalog[sku]["price"])
            text = f"  {sku} {name} x{a['filled']} @ {_money(unit)} = {_money(line_total)}"
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        any_backorder = any(a["backorder"] > 0 for a in order_lines)
        out.append("  status PARTIAL" if any_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
