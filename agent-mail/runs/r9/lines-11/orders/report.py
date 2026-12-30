"""Entry point: run the order pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_line, price_order, unit_price


def _money(value) -> str:
    d = Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return f"{d:.2f}"


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, rejected_parse = parse(orders_csv)

    # a sku is known only if it is in the catalog; catalog skus missing from
    # stock count as zero units on hand (they backorder)
    known_lines = []
    rejected_unknown = []
    for line in lines:
        if line["sku"] in catalog:
            known_lines.append(line)
        else:
            rejected_unknown.append((line["n"], "unknown sku"))
    full_stock = {sku: stock.get(sku, 0) for sku in catalog}

    allocated, rejected_alloc = allocate(known_lines, full_stock)

    rejected = sorted(
        list(rejected_parse) + rejected_unknown + list(rejected_alloc),
        key=lambda r: r[0],
    )

    # group allocated lines by order, keeping input order within each order
    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        if not order_lines:
            continue

        out = [f"ORDER {order_id}"]
        has_backorder = False
        for line in order_lines:
            sku = line["sku"]
            filled = line["filled"]
            backorder = line["backorder"]
            name = catalog[sku]["name"]
            unit = _money(unit_price(sku, catalog))
            total = _money(price_line(sku, filled, catalog))
            text = f"  {sku} {name} x{filled} @ {unit} = {total}"
            if backorder > 0:
                has_backorder = True
                text += f" (backorder {backorder})"
            out.append(text)

        totals = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        out.append(f"  subtotal {_money(totals['subtotal'])}")
        out.append(f"  tax {_money(totals['tax'])}")
        out.append(f"  shipping {_money(totals['shipping'])}")
        out.append(f"  total {_money(totals['total'])}")
        out.append("  status PARTIAL" if has_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"

    return "\n\n".join(blocks)
