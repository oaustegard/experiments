"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Return (allocs, rejected).

    lines: list of dict with keys n, order, sku, qty (in input order).
    stock: dict sku -> units on hand. Not mutated.
    allocs: list of dict with keys n, order, sku, qty, filled, backorder,
            one per accepted line, in input order.
    rejected: list of (n, reason) tuples; unknown skus get 'unknown sku'.
    """
    # Private copy, with 2 units of every sku held in reserve (never below 0).
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocs = []
    rejected = []

    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in stock:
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
