"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _money(value):
    return f"{value:.2f}"


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)

    rejected = list(parse_rejected) + list(alloc_rejected)
    rejected.sort(key=lambda r: r[0])

    # Group allocated lines by order, keeping input order within each order.
    by_order = {}
    for line in allocated:
        by_order.setdefault(line["order"], []).append(line)

    blocks = []
    for order_id in sorted(by_order):
        order_lines = by_order[order_id]
        priced = price_order(
            [
                {
                    "n": l["n"],
                    "order": l["order"],
                    "sku": l["sku"],
                    "filled": l["filled"],
                }
                for l in order_lines
            ],
            catalog,
        )
        backorders = {l["n"]: l["backorder"] for l in order_lines}

        out = [f"ORDER {order_id}"]
        has_backorder = False
        for priced_line in priced["lines"]:
            sku = priced_line["sku"]
            name = catalog[sku]["name"]
            text = (
                f"  {sku} {name} x{priced_line['filled']} "
                f"@ {_money(priced_line['unit_price'])} "
                f"= {_money(priced_line['line_total'])}"
            )
            backorder = backorders.get(priced_line["n"], 0)
            if backorder > 0:
                has_backorder = True
                text += f" (backorder {backorder})"
            out.append(text)
        out.append(f"  subtotal {_money(priced['subtotal'])}")
        out.append(f"  tax {_money(priced['tax'])}")
        out.append(f"  shipping {_money(priced['shipping'])}")
        out.append(f"  total {_money(priced['total'])}")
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
