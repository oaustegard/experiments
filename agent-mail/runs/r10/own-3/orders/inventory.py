RESERVE = 2


def allocate(lines, stock):
    """Allocate stock to order lines in input order.

    lines: list of dict with n, order, sku, qty (already merged, input order).
    stock: {sku: int}; never mutated.
    Returns (allocs, rejected):
      allocs: list of dict n, order, sku, qty, filled, backorder (same order as input,
              only lines whose sku is known).
      rejected: list of (n, reason) tuples; unknown sku -> 'unknown sku'.
    Every sku keeps RESERVE units back: only max(stock - RESERVE, 0) can be allocated.
    """
    remaining = {sku: max(int(qty) - RESERVE, 0) for sku, qty in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in stock:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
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
