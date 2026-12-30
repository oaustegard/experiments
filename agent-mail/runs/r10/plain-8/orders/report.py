"""Entry point: run the order pipeline and render the invoice text.

Pipeline (call order owned here):
    parser.parse(text) -> (lines, rejected)
    inventory.allocate(lines, stock) -> (allocs, rejected)
    pricing.price_order(lines, catalog) -> dict per order
"""

from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return format(Decimal(value).quantize(Decimal("0.01")), "f")


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Lines whose SKU is not in the catalog cannot be priced; reject them
    # before allocation so they do not consume stock.
    priceable = []
    for line in lines:
        if line["sku"] in catalog:
            priceable.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(priceable, stock)
    rejected = list(rejected) + list(alloc_rejected)

    # Group allocated lines by order (allocs are already in input-line order).
    by_order = {}
    for alloc in allocs:
        by_order.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )

        out = [f"ORDER {order_id}"]
        has_backorder = False
        for alloc, pl in zip(order_lines, priced["lines"]):
            name = catalog[alloc["sku"]]["name"]
            text = (
                f"  {alloc['sku']} {name} x{alloc['filled']}"
                f" @ {_money(pl['unit'])} = {_money(pl['total'])}"
            )
            if alloc["backorder"] > 0:
                has_backorder = True
                text += f" (backorder {alloc['backorder']})"
            out.append(text)

        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        out.append("  status PARTIAL" if has_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
