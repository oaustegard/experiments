"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dicts with keys n, order, sku, qty (already merged).
    stock: dict sku -> int units on hand. Never mutated.

    Returns (allocs, rejected):
      allocs: list of dicts n, order, sku, qty, filled, backorder
      rejected: list of (n, reason) tuples; reason 'unknown sku'
    """
    # Keep 2 units of every sku in reserve: only (stock - 2), never below 0, can be allocated.
    remaining = {sku: max(0, qty - 2) for sku, qty in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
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
