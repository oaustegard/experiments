"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    lines: list of dicts with keys n, order, sku, qty (any order).
    stock: dict sku -> int units on hand. Not mutated.

    Returns (allocs, rejected):
      allocs: list of dicts with keys n, order, sku, qty, filled, backorder,
              in ascending n order.
      rejected: list of (n, reason) tuples; reason 'unknown sku'.
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0.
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
