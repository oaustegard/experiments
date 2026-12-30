"""Allocate stock to accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    lines: list of dict with keys n:int, order:str, sku:str, qty:int
    stock: dict sku -> int (not mutated)

    Returns (allocs, rejected):
      allocs:   list of dict n, order, sku, qty, filled, backorder
      rejected: list of (n, reason) tuples
    """
    # Reserve 2 units of every sku: only (stock - 2), never below 0, is allocatable.
    remaining = {sku: max(0, qty - 2) for sku, qty in stock.items()}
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
