RESERVE = 2


def allocate(lines, stock):
    """Allocate stock to order lines in input order.

    Returns (allocated, rejected, stock_left):
      allocated  - list of dicts: n, order, sku, qty, filled, backorder
      rejected   - list of (n, reason) tuples for lines whose sku is unknown
      stock_left - new dict {sku: units left after allocation}
    The caller's stock dict is not mutated.
    """
    stock_left = dict(stock)
    # Units that may be allocated: stock minus the reserve, never below 0.
    available = {sku: max(0, qty - RESERVE) for sku, qty in stock.items()}
    allocated = []
    rejected = []
    for line in sorted(lines, key=lambda l: l["n"]):
        sku = line["sku"]
        if sku not in stock:
            rejected.append((line["n"], "unknown sku"))
            continue
        qty = line["qty"]
        filled = min(qty, available[sku])
        available[sku] -= filled
        stock_left[sku] -= filled
        allocated.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
            "filled": filled,
            "backorder": qty - filled,
        })
    return allocated, rejected, stock_left
