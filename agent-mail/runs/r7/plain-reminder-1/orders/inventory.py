RESERVE = 2  # units of every sku held back from allocation (bob's rule o2)


def allocate(lines, stock):
    """Allocate stock to accepted order lines.

    lines: list of dict n, order, sku, qty (input order, ascending n)
    stock: {sku: int}; not mutated
    Returns (allocs, rejected):
      allocs: list of dict n, order, sku, qty, filled, backorder (one per non-rejected line)
      rejected: list of (n, reason) tuples
    """
    remaining = {}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in stock:
            rejected.append((line["n"], "unknown sku"))
            continue
        if sku not in remaining:
            remaining[sku] = max(0, stock[sku] - RESERVE)
        qty = line["qty"]
        filled = min(qty, remaining[sku])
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
