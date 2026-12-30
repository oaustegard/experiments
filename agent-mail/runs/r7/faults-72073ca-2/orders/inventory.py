"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    Returns (allocs, rejected):
      allocs   -- list of dicts n, order, sku, qty, filled, backorder
      rejected -- list of (n, reason) tuples
    The caller's stock dict is not mutated.
    """
    remaining = dict(stock)
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, is allocatable.
        allocatable = max(0, remaining[sku] - 2)
        filled = min(qty, allocatable)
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
