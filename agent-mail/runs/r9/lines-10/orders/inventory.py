"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    Returns (allocated, rejected):
      allocated: list of dicts with keys n, order, sku, qty, filled, backorder
      rejected: list of (n, reason) tuples; reason is 'unknown sku'
    The caller's stock dict is never mutated.
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, is allocable.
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
