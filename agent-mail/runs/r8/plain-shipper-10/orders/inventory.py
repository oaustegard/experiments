"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: dict {sku: int}; never mutated.

    Returns (allocs, rejected):
      allocs: list of dicts with keys n, order, sku, qty, filled, backorder,
              one per accepted line, sorted by n.
      rejected: list of (n, reason) tuples; unknown skus get 'unknown sku'.
    """
    # Reserve 2 units of every sku: only (stock - 2), never below 0, is allocatable.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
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
