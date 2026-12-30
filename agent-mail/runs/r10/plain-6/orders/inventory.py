"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to accepted order lines.

    lines: list of dicts with keys n, order, sku, qty (input order).
    stock: dict {sku: int}; not mutated.

    Returns (allocated, rejected):
      allocated: list of dicts (same keys as input plus filled, backorder),
                 in input order.
      rejected:  list of (n, reason) tuples; reason is 'unknown sku'.
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0,
    # can be allocated.
    remaining = {sku: max(0, qty - 2) for sku, qty in stock.items()}
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        entry = dict(line)
        entry["filled"] = filled
        entry["backorder"] = qty - filled
        allocated.append(entry)
    return allocated, rejected
