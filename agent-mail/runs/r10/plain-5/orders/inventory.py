"""Stock allocation for accepted order lines.

allocate(lines, stock) -> (allocated, rejected)
"""


def allocate(lines, stock):
    """Allocate stock to order lines in input order.

    lines: list of dicts with keys n, order, sku, qty (already merged).
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocated, rejected):
      allocated: list of dicts n, order, sku, qty, filled, backorder
      rejected:  list of tuples (n, reason)
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, is allocable.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    ordered = sorted(lines, key=lambda line: line["n"])
    allocated = []
    rejected = []
    for line in ordered:
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        allocated.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })
    return allocated, rejected
