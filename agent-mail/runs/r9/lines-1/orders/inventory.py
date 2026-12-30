"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in the order given.

    lines: list of dicts with keys n, order, sku, qty (already merged, in input order).
    stock: {sku: int}. Not mutated.

    Returns (allocs, rejected):
      allocs: list of dicts n, order, sku, qty, filled, backorder (one per accepted line)
      rejected: list of (n, reason) tuples
    """
    remaining = dict(stock)
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        # Keep 2 units of every sku in reserve (rule o2): only stock - 2 is allocable.
        allocable = max(0, remaining[sku] - 2)
        filled = min(qty, allocable)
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
