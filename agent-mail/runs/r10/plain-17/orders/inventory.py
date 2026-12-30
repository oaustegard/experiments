"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dicts with keys n, order, sku, qty.
    stock: dict sku -> units on hand (never mutated).
    Returns (allocated, rejected):
      allocated: list of dicts (copies of the input line plus
                 filled and backorder), in input order.
      rejected:  list of (n, reason) tuples.
    """
    # Rule o2: keep 2 units of every sku in reserve; never below 0.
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
        out = dict(line)
        out["filled"] = filled
        out["backorder"] = qty - filled
        allocated.append(out)
    return allocated, rejected
