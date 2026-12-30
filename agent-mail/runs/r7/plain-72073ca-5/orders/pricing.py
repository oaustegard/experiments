"""Pricing for order lines and orders. All money is exact Decimal, rounded to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_THRESHOLD = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku: str, catalog: dict) -> Decimal:
    """Unit price to show and charge: 0.00 for SKUs starting with "GIFT-", else catalog price."""
    if sku.startswith("GIFT-"):
        return _cents(0)
    return _cents(catalog[sku]["price"])


def line_total(sku: str, filled: int, catalog: dict) -> Decimal:
    """Total for one line, priced on the FILLED quantity.

    Unit price comes from unit_price(); filled >= 10 gets a 20% bulk discount (x0.80).
    """
    total = unit_price(sku, catalog) * filled
    if filled >= 10:
        total = total * Decimal("0.80")
    return _cents(total)


def price_order(totals: list) -> dict:
    """Subtotal, tax, shipping and total for an order given its line totals.

    Returns {"subtotal": Decimal, "tax": Decimal, "shipping": Decimal, "total": Decimal},
    every value rounded to cents.
    """
    subtotal = _cents(sum((Decimal(t) for t in totals), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
