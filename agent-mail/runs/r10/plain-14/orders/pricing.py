"""Pricing: line totals and order totals. All money is exact Decimal, rounded to cents (ROUND_HALF_UP)."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")  # rule o5: bulk discount is 20%
BULK_MIN = 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _q(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku, price, filled):
    """Line total for `filled` units of `sku` at catalog price string `price`.

    Returns a 2dp string. Rule o1: skus starting with GIFT- are free (unit price 0.00).
    """
    unit = Decimal("0") if sku.startswith("GIFT-") else Decimal(price)
    total = unit * filled
    if filled >= BULK_MIN:
        total = total * BULK_FACTOR
    return str(_q(total))


def price_order(line_totals):
    """Order totals from a list of 2dp line-total strings.

    Returns {"subtotal", "tax", "shipping", "total"} as 2dp strings.
    """
    subtotal = _q(sum((Decimal(t) for t in line_totals), Decimal("0")))
    tax = _q(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < SHIPPING_LIMIT else Decimal("0.00")
    shipping = _q(shipping)
    total = _q(subtotal + tax + shipping)
    return {
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
