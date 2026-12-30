"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in ascending line-number order.

    Returns (allocated, rejected):
      allocated: list of new dicts, each with the original keys
                 (n, order, sku, qty) plus filled and backorder.
      rejected:  list of (n, reason) tuples; unknown SKUs get 'unknown sku'.
    The caller's stock dict is never mutated.
    """
    # Keep 2 units of every sku in reserve; never allocate below 0.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        allocated.append(dict(line, filled=filled, backorder=qty - filled))
    return allocated, rejected
