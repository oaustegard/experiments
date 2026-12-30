"""Pricing for orders. Exact decimal money, rounded ROUND_HALF_UP to cents.

Contract:
    price_order(lines:list[dict sku:str filled:int], catalog:dict)
        -> dict(lines:list[dict sku:str filled:int unit:str total:str discounted:bool],
                subtotal:str, tax:str, shipping:str, total:str)
    All money values are 2-decimal strings, e.g. '27.49'.
    Lines with filled == 0 are priced as 0.00 and kept in the list.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")   # rule o5: 20% off for filled >= 10
TAX_RATE = Decimal("0.0825")
SHIP_FEE = Decimal("5.00")
FREE_SHIP_AT = Decimal("50.00")
FREE_PREFIX = "GIFT-"           # rule o1: these skus are free


def _q(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def _s(x):
    return str(_q(x))


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0")
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    out_lines = []
    subtotal = Decimal("0")
    for ln in lines:
        sku = ln["sku"]
        filled = int(ln["filled"])
        unit = _unit_price(sku, catalog)
        discounted = filled >= BULK_QTY
        total = unit * filled
        if discounted:
            total = total * BULK_FACTOR
        total = _q(total)
        subtotal += total
        out_lines.append({
            "sku": sku,
            "filled": filled,
            "unit": _s(unit),
            "total": _s(total),
            "discounted": discounted,
        })

    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIP_AT:
        shipping = _q(SHIP_FEE)
    else:
        shipping = _q(Decimal("0"))
    total = _q(subtotal + tax + shipping)

    return {
        "lines": out_lines,
        "subtotal": _s(subtotal),
        "tax": _s(tax),
        "shipping": _s(shipping),
        "total": _s(total),
    }
