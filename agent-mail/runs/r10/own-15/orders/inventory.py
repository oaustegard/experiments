"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    Returns (allocs, rejected):
      allocs   -- list of dicts n, order, sku, qty, filled, backorder
                  (one per accepted line, in input order)
      rejected -- list of (n, reason) tuples; unknown skus get 'unknown sku'
    The caller's stock dict is never mutated.
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, can be allocated.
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
        backorder = qty - filled
        remaining[sku] -= filled
        allocs.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })
    return allocs, rejected
