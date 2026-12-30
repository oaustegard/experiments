"""Pricing for order lines and orders. All money is exact Decimal, rounded HALF_UP to cents."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off when filled >= 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku: str, filled: int, catalog: dict) -> dict:
    """Return {"unit": Decimal, "total": Decimal} for a line of `filled` units of `sku`."""
    if sku.startswith("GIFT-"):  # rule o1: GIFT- skus are free
        unit = Decimal("0")
    else:
        unit = Decimal(catalog[sku]["price"])
    total = unit * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return {"unit": _cents(unit), "total": _cents(total)}


def price_order(lines: list, catalog: dict) -> dict:
    """lines: list of dicts with "sku" and "filled" (filled quantity only).

    Returns {"subtotal", "tax", "shipping", "total"} as Decimal rounded to cents.
    """
    subtotal = sum((price_line(l["sku"], l["filled"], catalog)["total"] for l in lines), Decimal("0"))
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < SHIPPING_LIMIT else Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
