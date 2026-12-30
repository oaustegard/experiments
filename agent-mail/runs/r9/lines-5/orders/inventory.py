"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dict with keys n, order, sku, qty (ascending by n).
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocs, rejected):
      allocs: list of dict n, order, sku, qty, filled, backorder
      rejected: list of (n, reason) tuples
    """
    remaining = dict(stock)
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        # Keep 2 units of every sku in reserve (never allocated).
        available = max(0, remaining[sku] - 2)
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
