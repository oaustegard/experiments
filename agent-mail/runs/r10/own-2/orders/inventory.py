"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """allocate(lines, stock) -> (allocated, rejected)

    lines: list of dicts with n, order, sku, qty (extra keys are kept).
    stock: {sku: int}; not mutated.
    allocated: list of dicts (copies of input lines) with filled and backorder.
    rejected: list of (n, reason) tuples.
    """
    remaining = dict(stock)
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, is allocatable.
        available = max(0, remaining[sku] - 2)
        filled = min(qty, available)
        remaining[sku] -= filled
        out = dict(line)
        out["filled"] = filled
        out["backorder"] = qty - filled
        allocated.append(out)
    return allocated, rejected
