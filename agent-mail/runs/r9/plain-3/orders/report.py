from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return Decimal("0")
    return Decimal(catalog[sku]["price"])


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocations, alloc_rejected = allocate(lines, stock)

    rejected = list(parse_rejected) + list(alloc_rejected)

    # Unknown skus cannot be priced; reject them and drop their lines.
    priceable = []
    for alloc in allocations:
        if alloc["sku"] in catalog:
            priceable.append(alloc)
        else:
            rejected.append((alloc["n"], "unknown sku"))
    allocations = priceable

    rejected.sort(key=lambda item: item[0])

    # Group allocation lines by order, preserving input order within an order.
    grouped = {}
    for alloc in allocations:
        grouped.setdefault(alloc["order"], []).append(alloc)

    blocks = []
    for order_id in sorted(grouped):
        order_lines = grouped[order_id]
        priced = price_order(
            [{"sku": a["sku"], "filled": a["filled"]} for a in order_lines],
            catalog,
        )
        out = [f"ORDER {order_id}"]
        partial = False
        for alloc, line_total in zip(order_lines, priced["line_totals"]):
            sku = alloc["sku"]
            filled = alloc["filled"]
            backorder = alloc["backorder"]
            unit = _unit_price(sku, catalog)
            text = (
                f"  {sku} {catalog[sku]['name']} x{filled} "
                f"@ {_money(unit)} = {_money(line_total)}"
            )
            if backorder > 0:
                text += f" (backorder {backorder})"
                partial = True
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_out = ["REJECTED"]
        for n, reason in rejected:
            rej_out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
