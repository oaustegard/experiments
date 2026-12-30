"""Pricing for orders: line totals, subtotal, tax, shipping and total.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
Pricing uses FILLED quantity.
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off for filled >= 10
FREE_PREFIX = "GIFT-"          # rule o1: GIFT- skus are free
SHIP_FEE = Decimal("5.00")
SHIP_THRESHOLD = Decimal("50.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(str(catalog[sku]["price"]))


def price_line(sku: str, filled: int, catalog: dict) -> Decimal:
    """Line total for `filled` units of `sku`, rounded to cents."""
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines: list, catalog: dict) -> dict:
    """Price an order.

    lines: list of dicts with keys sku:str and filled:int.
    Returns dict with subtotal, tax, shipping, total (Decimal) and
    line_totals (list[Decimal], same order as lines).
    """
    line_totals = [price_line(l["sku"], l["filled"], catalog) for l in lines]
    subtotal = _cents(sum(line_totals, Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIP_FEE if Decimal("0") < subtotal < SHIP_THRESHOLD else Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
        "line_totals": line_totals,
    }
