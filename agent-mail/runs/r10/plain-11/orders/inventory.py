"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: {sku: int}; never mutated.

    Returns (allocs, rejected):
      allocs: list of dicts n, order, sku, qty, filled, backorder,
              in ascending n order.
      rejected: list of (n, reason) tuples.
    """
    # Keep 2 units of every sku in reserve (RULE o2).
    remaining = {sku: max(q - 2, 0) for sku, q in stock.items()}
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
