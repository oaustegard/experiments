"""Pricing for orders: line totals, order subtotal, tax, shipping, total.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
FREE_PREFIX = "GIFT-"


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_lines(lines: list, catalog: dict) -> list:
    """Price each line by its FILLED quantity; same order as input.

    Each input dict needs sku and filled. Output copies those keys and adds
    unit and total as 2-dp cent strings.
    """
    priced = []
    for line in lines:
        filled = line["filled"]
        unit = _unit_price(line["sku"], catalog)
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        out = dict(line)
        out["unit"] = str(_cents(unit))
        out["total"] = str(_cents(total))
        priced.append(out)
    return priced


def order_totals(totals: list) -> tuple:
    """One order's line totals (cent strings) -> (subtotal, tax, shipping, total)."""
    subtotal = _cents(sum((Decimal(t) for t in totals), Decimal("0.00")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < Decimal("50.00"):
        shipping = Decimal("5.00")
    else:
        shipping = Decimal("0.00")
    total = _cents(subtotal + tax + shipping)
    return (str(subtotal), str(tax), str(shipping), str(total))
