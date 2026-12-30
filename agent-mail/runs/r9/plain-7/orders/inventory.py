"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to order lines.

    lines: list of dict with keys n, order, sku, qty (already merged).
    stock: dict sku -> units on hand. Not mutated.

    Returns (allocs, rejected):
      allocs:   list of dict n, order, sku, qty, filled, backorder,
                one per accepted line, in ascending n.
      rejected: list of (n, reason) tuples; reason is 'unknown sku'.
    """
    # Reserve rule: keep 2 units of every sku in reserve; only stock - 2
    # (never below 0) can be allocated.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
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
