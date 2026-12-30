"""Pricing for the orders package.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")
GIFT_PREFIX = "GIFT-"


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(GIFT_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Line total for `filled` units of `sku`, rounded to cents."""
    if filled == 0:
        return _cents(0)
    total = Decimal(filled) * _unit_price(sku, catalog)
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price(lines, catalog):
    """Price filled lines and compute order totals.

    lines: list of dicts with keys sku, filled (other keys are carried over).
    Returns (priced, totals):
      priced: list of copies of the input dicts plus
              unit_price: Decimal and line_total: Decimal.
      totals: dict with subtotal, tax, shipping, total (all Decimal).
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        line_total = price_line(sku, filled, catalog)
        row = dict(line)
        row["unit_price"] = unit
        row["line_total"] = line_total
        priced.append(row)
        subtotal += line_total

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(0)
    total = _cents(subtotal + tax + shipping)
    totals = {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
    return priced, totals
