"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: dict sku -> int (not mutated).
    Returns (allocs, rejected):
      allocs: list of dicts n, order, sku, qty, filled, backorder (ascending n).
      rejected: list of tuples (n, reason) (ascending n).
    """
    # Keep 2 units of every sku in reserve; never allocate below 0.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        n = line["n"]
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((n, "unknown sku"))
            continue
        filled = min(qty, remaining[sku])
        backorder = qty - filled
        remaining[sku] -= filled
        allocs.append({
            "n": n,
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })
    return allocs, rejected
