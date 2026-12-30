from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # RULE o5.2: 20% off for filled >= 10
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku: str, filled: int, catalog: dict) -> Decimal:
    # RULE o1: any GIFT- sku is free.
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    unit = Decimal(catalog[sku]["price"])
    total = unit * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(line_totals: list) -> dict:
    subtotal = _cents(sum((Decimal(t) for t in line_totals), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
