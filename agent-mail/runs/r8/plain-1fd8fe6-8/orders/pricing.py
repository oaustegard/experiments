"""Pricing for orders: line totals and order totals, exact decimal to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
BULK_MIN_QTY = 10
FREE_PREFIX = "GIFT-"


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def line_total(price: str, filled: int) -> Decimal:
    """Total for one line: filled * unit price, 20% off when filled >= 10, to cents."""
    total = Decimal(price) * filled
    if filled >= BULK_MIN_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines: list) -> dict:
    """Price an order from its lines.

    Each line is a dict with keys sku:str, filled:int, price:str (catalog unit price).
    Returns dict with subtotal, tax, shipping, total as Decimal rounded to cents.
    """
    subtotal = Decimal("0")
    for line in lines:
        price = "0.00" if str(line["sku"]).startswith(FREE_PREFIX) else line["price"]
        subtotal += line_total(price, line["filled"])
    subtotal = _cents(subtotal)

    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)

    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
