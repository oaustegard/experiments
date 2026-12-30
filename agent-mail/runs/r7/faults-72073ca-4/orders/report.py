"""Entry point: run the order pipeline and render the invoice text."""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_orders


def process(orders_csv, catalog, stock):
    """process(orders_csv:str, catalog:dict, stock:dict) -> str"""
    lines, rejected = parse(orders_csv)
    # Lines whose sku is not in the catalog cannot be priced: reject them
    # here, before allocation, so they never take stock.
    priceable = []
    for line in lines:
        if line["sku"] in catalog:
            priceable.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))
    allocs, alloc_rejected = allocate(priceable, stock)
    rejected = sorted(list(rejected) + list(alloc_rejected), key=lambda r: r[0])

    priced = price_orders(allocs, catalog)
    alloc_by_n = {a["n"]: a for a in allocs}

    blocks = []
    for order in sorted(priced):
        info = priced[order]
        block = [f"ORDER {order}"]
        for line in info["lines"]:
            alloc = alloc_by_n[line["n"]]
            name = catalog[line["sku"]]["name"]
            text = (
                f"  {line['sku']} {name} x{line['filled']}"
                f" @ {line['unit']} = {line['total']}"
            )
            if alloc["backorder"] > 0:
                text += f" (backorder {alloc['backorder']})"
            block.append(text)
        block.append(f"  subtotal {info['subtotal']}")
        block.append(f"  tax {info['tax']}")
        block.append(f"  shipping {info['shipping']}")
        block.append(f"  total {info['total']}")
        partial = any(
            alloc_by_n[line["n"]]["backorder"] > 0 for line in info["lines"]
        )
        block.append("  status PARTIAL" if partial else "  status COMPLETE")
        blocks.append("\n".join(block))

    if rejected:
        block = ["REJECTED"]
        for n, reason in rejected:
            block.append(f"  line {n}: {reason}")
        blocks.append("\n".join(block))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
