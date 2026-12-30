"""Allocate stock to accepted order lines."""

RESERVE = 2


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dict with keys n, order, sku, qty.
    stock: dict sku -> units on hand (never mutated).

    Returns (allocs, rejected):
      allocs: list of dict n, order, sku, qty, filled, backorder (one per
              line that was not rejected, in input order).
      rejected: list of (n, reason) tuples.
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
        # Keep RESERVE units of every sku back: only (stock - RESERVE) is sellable.
        available = max(0, remaining[sku] - RESERVE)
        filled = min(qty, available)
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
