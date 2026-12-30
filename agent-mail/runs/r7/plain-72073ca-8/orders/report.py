from decimal import Decimal, ROUND_HALF_UP

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price


def _money(value) -> str:
    return str(Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def process(orders_csv: str, catalog: dict, stock: dict) -> str:
    # 1. parse: lines (merged, first-appearance order) + parser rejections
    lines, parse_rejected = parse(orders_csv)

    rejected = {}
    for n, reason in parse_rejected:
        rejected[n] = reason

    # 2. unknown sku: reject here, before allocation/pricing
    known_lines = []
    for line in lines:
        if line["sku"] not in catalog:
            rejected[line["n"]] = "unknown sku"
        else:
            known_lines.append(line)

    # 3. allocate stock
    allocs, alloc_rejected = allocate(known_lines, stock)
    for n, reason in alloc_rejected:
        rejected[n] = reason

    backorder = {a["n"]: a["backorder"] for a in allocs}

    # 4. price (only lines that were not rejected and have an allocation)
    priced_input = [
        {"n": a["n"], "order": a["order"], "sku": a["sku"], "filled": a["filled"]}
        for a in allocs
    ]
    orders = price(priced_input, catalog)

    blocks = []
    for order in sorted(orders, key=lambda o: o["order"]):
        if not order["lines"]:
            continue
        out = [f"ORDER {order['order']}"]
        for ln in order["lines"]:
            name = catalog[ln["sku"]]["name"]
            text = (
                f"  {ln['sku']} {name} x{ln['filled']} @ {_money(ln['unit'])}"
                f" = {_money(ln['total'])}"
            )
            bo = backorder.get(ln["n"], 0)
            if bo > 0:
                text += f" (backorder {bo})"
            out.append(text)
        out.append(f"  subtotal {_money(order['subtotal'])}")
        out.append(f"  tax {_money(order['tax'])}")
        out.append(f"  shipping {_money(order['shipping'])}")
        out.append(f"  total {_money(order['total'])}")
        partial = any(backorder.get(ln["n"], 0) > 0 for ln in order["lines"])
        out.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(out))

    if rejected:
        out = ["REJECTED"]
        for n in sorted(rejected):
            out.append(f"  line {n}: {rejected[n]}")
        blocks.append("\n".join(out))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
