"""Pricing for orders: line totals, subtotal, tax, shipping, total.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIP_FEE = Decimal("5.00")
FREE_SHIP_AT = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _cents(x):
    return Decimal(x).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    """lines: list of dicts with sku:str, filled:int. catalog: {sku: {"price": str}}.

    Returns dict(lines=[{sku, filled, unit, line_total}], subtotal, tax, shipping, total),
    money values as 2-decimal strings.
    """
    priced = []
    subtotal = Decimal("0")
    for line in lines:
        sku = line["sku"]
        filled = max(int(line["filled"]), 0)
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": str(_cents(unit)),
            "line_total": str(total),
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIP_FEE if Decimal("0") < subtotal < FREE_SHIP_AT else Decimal("0")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
