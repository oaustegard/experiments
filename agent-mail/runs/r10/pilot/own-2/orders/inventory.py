"""Stock allocation for accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
"""


def allocate(lines, stock):
    """Allocate stock to order lines in input order.

    lines: list of dicts with keys n, order, sku, qty (already merged).
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocated, rejected):
      allocated: list of dicts n, order, sku, qty, filled, backorder
      rejected:  list of (n, reason) tuples
    """
    # Reserve: 2 units of every sku are kept back and never allocated.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        filled = min(qty, remaining[sku])
        backorder = qty - filled
        remaining[sku] -= filled
        allocated.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })
    return allocated, rejected
