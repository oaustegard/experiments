"""Pricing for the orders package.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")  # 20% bulk discount for filled >= 10
BULK_MIN = 10
FREE_PREFIX = "GIFT-"


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def line_total(sku, filled, catalog):
    """Return the 2dp decimal string total for `filled` units of `sku`."""
    if filled <= 0:
        return str(_q(0))
    if sku.startswith(FREE_PREFIX):
        unit = Decimal("0")
    else:
        unit = Decimal(catalog[sku]["price"])
    total = unit * filled
    if filled >= BULK_MIN:
        total = total * BULK_FACTOR
    return str(_q(total))


def price_order(line_totals):
    """Given a list of 2dp line-total strings, return the order summary.

    Returns dict with subtotal, tax, shipping, total (all 2dp strings).
    """
    subtotal = sum((Decimal(t) for t in line_totals), Decimal("0"))
    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < Decimal("50.00"):
        shipping = _q("5.00")
    else:
        shipping = _q("0.00")
    total = _q(subtotal + tax + shipping)
    return {
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }


def unit_price(sku, catalog):
    """Return the 2dp unit price string for `sku` ('0.00' for GIFT- skus)."""
    if sku.startswith(FREE_PREFIX):
        return str(_q(0))
    return str(_q(Decimal(catalog[sku]["price"])))
