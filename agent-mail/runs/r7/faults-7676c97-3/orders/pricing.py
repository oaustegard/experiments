from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
FREE_PREFIX = "GIFT-"
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku: str, filled: int, catalog: dict) -> Decimal:
    """Total for one line: filled * unit price, bulk discount if filled >= 10."""
    if sku.startswith(FREE_PREFIX):
        return ZERO.quantize(CENT)
    unit = Decimal(catalog[sku]["price"])
    total = unit * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(line_totals: list) -> dict:
    """Subtotal, tax, shipping and total for an order given its line totals."""
    subtotal = _cents(sum((Decimal(t) for t in line_totals), ZERO))
    tax = _cents(subtotal * TAX_RATE)
    if ZERO < subtotal < SHIPPING_LIMIT:
        shipping = SHIPPING_FEE
    else:
        shipping = ZERO
    total = _cents(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
