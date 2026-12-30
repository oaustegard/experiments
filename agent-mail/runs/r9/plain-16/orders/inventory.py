"""Stock allocation for accepted order lines.

allocate(lines, stock) -> (allocs, rejected)

- lines: list of dicts with keys n, order, sku, qty, in input order.
- stock: {sku: int}; never mutated.
- allocs: one dict per allocated line: n, order, sku, qty, filled, backorder.
- rejected: list of (n, reason) tuples; unknown SKUs get reason "unknown sku".
"""


def allocate(lines, stock):
    # Rule o2: keep 2 units of every sku in reserve; never allocate below 0.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocs = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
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
