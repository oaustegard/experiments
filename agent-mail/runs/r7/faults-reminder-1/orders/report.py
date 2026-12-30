"""Entry point: run the pipeline and render the invoice text."""

from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import line_total, price_order, unit_price


def _money(value) -> str:
    d = Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return format(d, "f")


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    lines, rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, dict(stock))

    rejected = sorted(
        list(rejected) + list(alloc_rejected), key=lambda r: r[0]
    )

    # Group allocated lines by order, keeping input order within each order.
    grouped = {}
    for line in allocated:
        grouped.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(grouped):
        order_lines = grouped[order_id]
        out = [f"ORDER {order_id}"]
        for line in order_lines:
            sku = line["sku"]
            filled = line["filled"]
            backorder = line["backorder"]
            item = catalog[sku]
            total = line_total(sku, filled, catalog)
            text = (
                f"  {sku} {item['name']} x{filled} @ {_money(unit_price(sku, catalog))}"
                f" = {_money(total)}"
            )
            if backorder > 0:
                text += f" (backorder {backorder})"
            out.append(text)

        priced = price_order(
            [{"sku": l["sku"], "filled": l["filled"]} for l in order_lines],
            catalog,
        )
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
        partial = any(l["backorder"] > 0 for l in order_lines)
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
