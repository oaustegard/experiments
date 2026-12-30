"""Allocate stock to order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocations, rejected):
      allocations: list of dicts n, order, sku, qty, filled, backorder
                   (in processing order).
      rejected: list of (n, reason) tuples; reason 'unknown sku'.
    """
    remaining = dict(stock)
    allocations = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        # Rule o2: 2 units of every sku are kept in reserve.
        available = max(0, remaining[sku] - 2)
        filled = min(qty, available)
        backorder = qty - filled
        remaining[sku] -= filled
        allocations.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })
    return allocations, rejected
