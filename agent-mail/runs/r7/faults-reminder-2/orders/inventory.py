"""Stock allocation for accepted order lines."""


def allocate(lines, stock):
    """Allocate stock to lines in input order.

    Returns one entry per input line, in the same order. Unknown-sku lines
    carry reason='unknown sku' with filled=0 and backorder=0. The caller's
    stock dict is not mutated.
    """
    remaining = dict(stock)
    result = []
    for line in lines:
        sku = line["sku"]
        qty = line["qty"]
        entry = {
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "qty": qty,
        }
        if sku not in remaining:
            entry["filled"] = 0
            entry["backorder"] = 0
            entry["reason"] = "unknown sku"
        else:
            # Keep 2 units of every sku in reserve.
            available = max(0, remaining[sku] - 2)
            filled = min(qty, available)
            remaining[sku] -= filled
            entry["filled"] = filled
            entry["backorder"] = qty - filled
        result.append(entry)
    return result
