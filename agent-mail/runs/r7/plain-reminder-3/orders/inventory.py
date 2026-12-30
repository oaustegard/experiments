RESERVE = 2  # units of each sku kept back from allocation


def allocate(lines, stock):
    """Allocate stock to order lines.

    lines: list of dict with n, order, sku, qty (already merged).
    stock: dict sku -> int. Not mutated.
    Returns (allocs, rejected):
      allocs: list of dict n, order, sku, qty, filled, backorder (input order)
      rejected: list of (n, reason)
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
