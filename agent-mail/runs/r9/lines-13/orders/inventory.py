"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to order lines in ascending line-number order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: {sku: int}; never mutated.
    Returns (allocs, rejected):
      allocs: list of dicts n, order, sku, qty, filled, backorder, sorted by n.
      rejected: list of (n, reason) tuples.
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, can be allocated.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        n = line["n"]
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((n, "unknown sku"))
            continue
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        allocs.append({
            "n": n,
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })
    return allocs, rejected
