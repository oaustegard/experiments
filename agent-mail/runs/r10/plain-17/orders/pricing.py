"""Pricing for order lines and orders. All money is exact Decimal, rounded to cents (ROUND_HALF_UP)."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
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
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """lines: list of dicts with sku and filled (filled quantity only).

    Returns dict with line_totals (list of Decimal, same order as lines),
    subtotal, tax, shipping, total (all Decimal, cents).
    """
    line_totals = [price_line(l["sku"], l["filled"], catalog) for l in lines]
    subtotal = _cents(sum(line_totals, Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)
    return {
        "line_totals": line_totals,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
