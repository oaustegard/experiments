"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_orders


def process(orders_csv, catalog, stock):
    lines, parse_rejected = parse(orders_csv)
    allocated, alloc_rejected = allocate(lines, stock)
    priced = price_orders(allocated, catalog)

    # price_orders keeps one output line per input line, in input order, per order.
    # Backorder is not in its output, so take it from the allocated lines by position.
    backorders = {}
    for line in allocated:
        backorders.setdefault(line["order"], []).append(line.get("backorder", 0))

    blocks = []
    for order_id in sorted(priced):
        info = priced[order_id]
        out = [f"ORDER {order_id}"]
        bo_list = backorders.get(order_id, [])
        for i, item in enumerate(info["lines"]):
            name = catalog[item["sku"]]["name"]
            bo = bo_list[i] if i < len(bo_list) else 0
            text = (f"  {item['sku']} {name} x{item['filled']} @ {item['unit']}"
                    f" = {item['line_total']}")
            if bo > 0:
                text += f" (backorder {bo})"
            out.append(text)
        out.append(f"  subtotal {info['subtotal']}")
        out.append(f"  tax {info['tax']}")
        out.append(f"  shipping {info['shipping']}")
        out.append(f"  total {info['total']}")
        status = "PARTIAL" if any(b > 0 for b in bo_list) else "COMPLETE"
        out.append(f"  status {status}")
        blocks.append("\n".join(out))

    rejected = sorted(list(parse_rejected) + list(alloc_rejected), key=lambda r: r[0])
    if rejected:
        out = ["REJECTED"]
        for n, reason in rejected:
            out.append(f"  line {n}: {reason}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
