"""Pricing for orders. Exact decimal money, rounded ROUND_HALF_UP to cents.

Contract:
    price_line(sku:str, filled:int, catalog:dict) -> Decimal
    price_order(lines:list[dict sku:str filled:int], catalog:dict) -> dict(
        subtotal:Decimal tax:Decimal shipping:Decimal total:Decimal
        lines:list[dict sku:str filled:int unit:Decimal total:Decimal])
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
FREE_PREFIX = "GIFT-"
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(str(catalog[sku]["price"]))


def price_line(sku: str, filled: int, catalog: dict) -> Decimal:
    """Line total for `filled` units of `sku`, rounded to cents."""
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines: list, catalog: dict) -> dict:
    """Price one order's filled lines. Returns subtotal, tax, shipping, total and priced lines."""
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        total = price_line(sku, filled, catalog)
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": _unit_price(sku, catalog),
            "total": total,
        })
        subtotal += total
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < FREE_SHIPPING_AT else Decimal("0.00")
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
        "lines": priced,
    }
