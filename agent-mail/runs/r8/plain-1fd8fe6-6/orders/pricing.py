"""Pricing for order lines and orders. All money is exact Decimal, rounded to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku: str, filled: int, unit: str) -> Decimal:
    """Line total for `filled` units of `sku` at decimal-string price `unit`.

    SKUs starting with GIFT- are free. Filled quantity >= 10 gets 20% off.
    """
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    total = Decimal(unit) * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(line_totals: list[Decimal]) -> dict:
    """Order totals from already-priced line totals.

    Returns {"subtotal", "tax", "shipping", "total"} as Decimals quantized to cents.
    """
    subtotal = _cents(sum((Decimal(t) for t in line_totals), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
