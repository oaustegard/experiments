"""Allocate stock to accepted order lines."""

RESERVE = 2  # units of every sku kept back; never allocated


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dicts with keys n, order, sku, qty (already merged).
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocs, rejected):
      allocs: list of dicts n, order, sku, qty, filled, backorder (same order as lines
              for accepted lines).
      rejected: list of (n, reason) tuples; unknown SKUs get 'unknown sku'.

    Each sku keeps RESERVE units in reserve: only max(0, stock - RESERVE) is allocable.
    """
    remaining = dict(stock)
    ordered = sorted(lines, key=lambda line: line["n"])
    allocs = []
    rejected = []
    for line in ordered:
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        available = max(0, remaining[sku] - RESERVE)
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
