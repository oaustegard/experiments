"""Stock allocation for accepted order lines.

allocate(lines, stock) -> (allocs, rejected)
  lines:    list of dict with keys n, order, sku, qty (accepted, merged lines)
  stock:    dict sku -> int (not mutated)
  allocs:   list of dict with keys n, order, sku, qty, filled, backorder
  rejected: list of (n, reason) tuples
"""


def allocate(lines, stock):
    # 2 units of every sku are held in reserve; only the rest can be allocated.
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
