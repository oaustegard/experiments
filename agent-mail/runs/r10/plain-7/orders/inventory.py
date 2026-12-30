"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Return (allocated, rejected).

    lines: list of dicts {n, order, sku, qty} (already merged).
    stock: {sku: int}; not mutated.
    allocated: list of dicts {n, order, sku, qty, filled, backorder},
               in ascending line-number order.
    rejected: list of (n, reason) tuples; reason 'unknown sku'.
    """
    # Reserve: keep 2 units of every sku back; only (stock - 2) can be allocated.
    remaining = {sku: max(0, units - 2) for sku, units in stock.items()}
    allocated = []
    rejected = []

    for line in sorted(lines, key=lambda ln: ln["n"]):
        sku = line["sku"]
        qty = line["qty"]
        if sku not in remaining:
            rejected.append((line["n"], "unknown sku"))
            continue
        filled = min(qty, remaining[sku])
        remaining[sku] -= filled
        allocated.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })

    return allocated, rejected
