"""Pricing for orders: exact decimal arithmetic, rounded ROUND_HALF_UP to cents.

Contract:
    price_line(sku:str, filled:int, catalog:dict) -> str
    price_order(lines:list[dict sku:str filled:int], catalog:dict) -> dict(
        line_totals:list[str], subtotal:str, tax:str, shipping:str, total:str)
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_THRESHOLD = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(amount: Decimal) -> Decimal:
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_line(sku: str, filled: int, catalog: dict) -> str:
    """Line total for `filled` units of `sku`, as a 2dp string."""
    total = Decimal(filled) * _unit_price(sku, catalog)
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return str(_cents(total))


def price_order(lines: list, catalog: dict) -> dict:
    """Price an order from its filled lines (pricing uses FILLED quantity)."""
    line_totals = [Decimal(price_line(l["sku"], l["filled"], catalog)) for l in lines]
    subtotal = _cents(sum(line_totals, ZERO))
    tax = _cents(subtotal * TAX_RATE)
    if ZERO < subtotal < FREE_SHIPPING_THRESHOLD:
        shipping = SHIPPING_FEE
    else:
        shipping = ZERO
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "line_totals": [str(t) for t in line_totals],
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
