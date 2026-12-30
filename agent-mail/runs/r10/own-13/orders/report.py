"""Entry point: run the order pipeline and render the invoice text.

Contract: process(orders_csv:str, catalog:dict, stock:dict) -> str
"""

from orders.parser import parse
from orders.inventory import allocate
from orders.pricing import price_order


def _order_block(order_id, rows, catalog):
    priced = price_order(
        [{"sku": r["sku"], "filled": r["filled"]} for r in rows],
        catalog,
    )
    out = [f"ORDER {order_id}"]
    for row, pl in zip(rows, priced["lines"]):
        name = catalog[row["sku"]]["name"]
        text = (f"  {row['sku']} {name} x{row['filled']}"
                f" @ {pl['unit']} = {pl['total']}")
        if row["backorder"] > 0:
            text += f" (backorder {row['backorder']})"
        out.append(text)
    out.append(f"  subtotal {priced['subtotal']}")
    out.append(f"  tax {priced['tax']}")
    out.append(f"  shipping {priced['shipping']}")
    out.append(f"  total {priced['total']}")
    # RULE o3: status line after total.
    partial = any(row["backorder"] > 0 for row in rows)
    out.append("  status PARTIAL" if partial else "  status COMPLETE")
    return "\n".join(out)


def process(orders_csv, catalog, stock):
    lines, rejected = parse(orders_csv)

    # Lines whose sku is not in the catalog cannot be priced: reject them here.
    known = []
    for line in lines:
        if line["sku"] in catalog:
            known.append(line)
        else:
            rejected.append((line["n"], "unknown sku"))

    allocated, more_rejected = allocate(known, stock)
    rejected = sorted(rejected + more_rejected, key=lambda r: r[0])

    by_order = {}
    for row in sorted(allocated, key=lambda r: r["n"]):
        by_order.setdefault(row["order"], []).append(row)

    blocks = [_order_block(oid, by_order[oid], catalog)
              for oid in sorted(by_order)]

    if rejected:
        rej_lines = ["REJECTED"]
        rej_lines += [f"  line {n}: {reason}" for n, reason in rejected]
        blocks.append("\n".join(rej_lines))

    if not blocks:
        return "NO ORDERS"
    return "\n\n".join(blocks)
