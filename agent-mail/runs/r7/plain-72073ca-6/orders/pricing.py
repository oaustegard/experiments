"""Pricing: line totals and order totals. All money is exact Decimal, ROUND_HALF_UP to cents."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _fmt(value: Decimal) -> str:
    return f"{_cents(value):.2f}"


def line_total(sku: str, filled: int, catalog: dict) -> str:
    """Total for one line, using the FILLED quantity. Returns a 2-decimal string."""
    if sku.startswith(FREE_PREFIX):
        unit = Decimal("0")
    else:
        unit = Decimal(catalog[sku]["price"])
    total = unit * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _fmt(total)


def price_order(line_totals: list) -> dict:
    """Order totals from its line totals (2-decimal strings).

    Returns {"subtotal", "tax", "shipping", "total"}, each a 2-decimal string.
    """
    subtotal = _cents(sum((Decimal(t) for t in line_totals), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    total = subtotal + tax + shipping
    return {
        "subtotal": _fmt(subtotal),
        "tax": _fmt(tax),
        "shipping": _fmt(shipping),
        "total": _fmt(total),
    }
