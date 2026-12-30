"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    lines: list of dict with keys n, order, sku, qty.
    stock: {sku: int}; never mutated.
    Returns (allocated, rejected):
      allocated: list of dict n, order, sku, qty, filled, backorder
      rejected:  list of (n, reason)
    """
    remaining = dict(stock)
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        # Reserve rule: 2 units of every sku are kept back, never allocated.
        available = max(0, remaining[sku] - 2)
        filled = min(qty, available)
        backorder = qty - filled
        remaining[sku] -= filled
        allocated.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": backorder,
        })
    return allocated, rejected
