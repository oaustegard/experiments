"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocations, rejected):
      allocations: list of dicts n, order, sku, qty, filled, backorder
                   (known skus only, in input order)
      rejected: list of (n, 'unknown sku') tuples
    """
    # Keep 2 units of every sku in reserve (RULE o2).
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocations = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        allocations.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })
    return allocations, rejected
