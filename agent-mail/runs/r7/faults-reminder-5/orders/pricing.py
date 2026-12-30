"""Pricing: exact decimal line totals, order subtotal, tax, shipping and total."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_MIN = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIP_FEE = Decimal("5.00")
FREE_SHIP_FROM = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_orders(lines, catalog):
    """Price filled lines, grouped by order in first-appearance order.

    lines:   list of dicts {n:int, order:str, sku:str, filled:int}
    catalog: {sku: {"name": str, "price": "12.50"}}
    returns: list of dicts {order, lines, subtotal, tax, shipping, total}
             where lines is a list of {n, sku, filled, unit, line_total}.
    """
    orders = {}
    for line in lines:
        if line["sku"].startswith("GIFT-"):
            unit = Decimal("0.00")
        else:
            unit = Decimal(catalog[line["sku"]]["price"])
        filled = int(line["filled"])
        raw = Decimal(filled) * unit
        if filled >= BULK_MIN:
            raw = raw * BULK_FACTOR
        priced = {
            "n": line["n"],
            "sku": line["sku"],
            "filled": filled,
            "unit": unit,
            "line_total": _cents(raw),
        }
        orders.setdefault(line["order"], []).append(priced)

    result = []
    for order, priced_lines in orders.items():
        subtotal = sum((l["line_total"] for l in priced_lines), Decimal("0.00"))
        subtotal = _cents(subtotal)
        tax = _cents(subtotal * TAX_RATE)
        shipping = SHIP_FEE if Decimal("0") < subtotal < FREE_SHIP_FROM else Decimal("0.00")
        shipping = _cents(shipping)
        total = _cents(subtotal + tax + shipping)
        result.append({
            "order": order,
            "lines": priced_lines,
            "subtotal": subtotal,
            "tax": tax,
            "shipping": shipping,
            "total": total,
        })
    return result
