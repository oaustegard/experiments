"""Entry point: run the order pipeline and render the invoice text.

process(orders_csv:str, catalog:dict, stock:dict) -> str
"""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_orders


def _money(value):
    return f"{value:.2f}"


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # A sku missing from the catalog cannot be priced: reject it before stock.
    priced_candidates = []
    for line in lines:
        if line["sku"] in catalog:
            priced_candidates.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocated, alloc_rejected = allocate(priced_candidates, stock)
    rejected.extend(alloc_rejected)

    backorder_by_n = {a["n"]: a["backorder"] for a in allocated}

    orders = price_orders(allocated, catalog)

    blocks = []
    for order_id in sorted(orders):
        order = orders[order_id]
        out = [f"ORDER {order_id}"]
        has_backorder = False
        for line in order["lines"]:
            name = catalog[line["sku"]]["name"]
            text = (
                f"  {line['sku']} {name} x{line['filled']} "
                f"@ {_money(line['unit'])} = {_money(line['total'])}"
            )
            backorder = backorder_by_n.get(line["n"], 0)
            if backorder > 0:
                has_backorder = True
                text += f" (backorder {backorder})"
            out.append(text)
        out.append(f"  subtotal {_money(order['subtotal'])}")
        out.append(f"  tax {_money(order['tax'])}")
        out.append(f"  shipping {_money(order['shipping'])}")
        out.append(f"  total {_money(order['total'])}")
        out.append("  status PARTIAL" if has_backorder else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        rej_lines = ["REJECTED"]
        for n, reason in sorted(rejected, key=lambda r: r[0]):
            rej_lines.append(f"  line {n}: {reason}")
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
