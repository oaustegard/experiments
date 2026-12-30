"""Pricing for orders: line totals, subtotal, tax, shipping, total.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULT = Decimal("0.80")  # rule o5: 20% off when filled >= 10
BULK_MIN = 10
SHIP_FEE = Decimal("5.00")
SHIP_THRESHOLD = Decimal("50.00")
FREE_PREFIX = "GIFT-"  # rule o1: GIFT- skus are free


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def _line_total(sku, filled, catalog):
    if filled <= 0:
        return Decimal("0.00")
    total = filled * _unit_price(sku, catalog)
    if filled >= BULK_MIN:
        total = total * BULK_MULT
    return _cents(total)


def price_order(lines, catalog):
    """lines: list of dict sku:str filled:int (filled, not ordered, quantity).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict with subtotal, tax, shipping, total (2-dp strings) and
    lines: list of dict sku, filled, unit, total (2-dp strings), in input order.
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = Decimal("0.00") if filled <= 0 else _unit_price(sku, catalog)
        total = _line_total(sku, filled, catalog)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": _cents(unit),
            "total": total,
        })
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIP_FEE if Decimal("0") < subtotal < SHIP_THRESHOLD else Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
        "lines": [
            {"sku": p["sku"], "filled": p["filled"],
             "unit": str(p["unit"]), "total": str(p["total"])}
            for p in priced
        ],
    }
