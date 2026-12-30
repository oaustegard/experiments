"""Pricing for orders: line totals, order summary.

All money is exact Decimal, rounded ROUND_HALF_UP to cents. Money values
cross module boundaries as decimal strings with 2 places, e.g. "12.50".
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% bulk discount
FREE_PREFIX = "GIFT-"          # rule o1: GIFT- skus are free
SHIPPING_FEE = Decimal("5.00")
SHIPPING_UNDER = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_lines(lines, catalog):
    """lines: list of dict sku:str filled:int.
    Returns list of dict sku:str filled:int unit:str total:str."""
    priced = []
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = Decimal(filled) * unit
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": str(_cents(unit)),
            "total": str(total),
        })
    return priced


def summarize(priced):
    """priced: list of dict sku filled unit total (total is a decimal string).
    Returns dict subtotal:str tax:str shipping:str total:str."""
    subtotal = sum((_cents(line["total"]) for line in priced), Decimal("0.00"))
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < SHIPPING_UNDER else Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }


def price(lines, catalog):
    """Convenience: price_lines + summarize.
    Returns (priced:list[dict], summary:dict)."""
    priced = price_lines(lines, catalog)
    return priced, summarize(priced)
