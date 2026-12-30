from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")
BULK_MIN = 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku: str, filled: int, catalog: dict) -> Decimal:
    """Line total in dollars, rounded to cents. Uses FILLED quantity."""
    if sku.startswith("GIFT-"):
        return ZERO
    unit = Decimal(catalog[sku]["price"])
    total = unit * filled
    if filled >= BULK_MIN:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(line_totals: list) -> dict:
    """Order-level amounts from the list of line totals (Decimal, cents).

    Returns dict with subtotal, tax, shipping, total (all Decimal, 0.01).
    """
    subtotal = _cents(sum((Decimal(t) for t in line_totals), ZERO))
    tax = _cents(subtotal * TAX_RATE)
    if ZERO < subtotal < SHIPPING_LIMIT:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = ZERO
    total = _cents(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
