"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to order lines in input order.

    lines: list of dict with keys n, order, sku, qty.
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocs, rejected):
      allocs: list of dict n, order, sku, qty, filled, backorder
              (one per accepted line, in input order)
      rejected: list of (n, reason) tuples
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, is allocatable.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        allocs.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })
    return allocs, rejected
