"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    Returns (allocs, rejected):
      allocs   -- list of dicts with keys n, order, sku, qty, filled, backorder
      rejected -- list of (n, reason) tuples
    The caller's ``stock`` dict is never mutated.
    """
    # Keep 2 units of every sku in reserve (never allocated).
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    ordered = sorted(lines, key=lambda line: line["n"])
    allocs = []
    rejected = []
    for line in ordered:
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
