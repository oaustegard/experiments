"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in the given (input) order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: dict sku -> int units on hand. Not mutated.

    Returns (allocs, rejected):
      allocs: list of dicts n, order, sku, qty, filled, backorder
              (one per accepted line, in input order)
      rejected: list of (n, reason) tuples; reason 'unknown sku'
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
        # Keep 2 units of every sku in reserve (never allocated).
        available = max(remaining[sku] - 2, 0)
        filled = min(qty, available)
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
