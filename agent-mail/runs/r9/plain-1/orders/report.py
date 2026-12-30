"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return f"{Decimal(value).quantize(Decimal('0.01')):.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Lines whose SKU is not in the catalog cannot be priced; reject them here.
    priceable = []
    for line in lines:
        if line["sku"] in catalog:
            priceable.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocs, alloc_rejected = allocate(priceable, stock)
    rejected = list(rejected) + list(alloc_rejected)

    # Group allocated lines by order (allocs keep input order).
    orders = {}
    for a in allocs:
        orders.setdefault(a["order"], []).append(a)

    blocks = []
    for order_id in sorted(orders):
        order_lines = orders[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        for a, pl in zip(order_lines, priced["lines"]):
            name = catalog[a["sku"]]["name"]
            text = (
                f"  {a['sku']} {name} x{a['filled']} @ {_money(pl['unit'])}"
                f" = {_money(pl['line_total'])}"
            )
            if a["backorder"] > 0:
                text += f" (backorder {a['backorder']})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(a["backorder"] > 0 for a in order_lines)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
