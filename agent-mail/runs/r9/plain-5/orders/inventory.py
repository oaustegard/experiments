"""Allocate stock to order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dicts with keys n, order, sku, qty (already merged).
    stock: dict sku -> units on hand. Not mutated.

    Returns (alloc, rejected):
      alloc: list of dicts n, order, sku, qty, filled, backorder (input order).
      rejected: list of (n, reason) tuples; reason is 'unknown sku'.
    """
    remaining = dict(stock)
    alloc = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        # Rule o2: keep 2 units of every sku in reserve.
        filled = min(qty, max(remaining[sku] - 2, 0))
        backorder = qty - filled
        remaining[sku] -= filled
        alloc.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })
    return alloc, rejected
