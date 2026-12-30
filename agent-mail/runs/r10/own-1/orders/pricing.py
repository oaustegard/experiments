"""Pricing for orders. All money is exact Decimal, rounded HALF_UP to cents.

Contract:
    price_order(lines:list[dict sku:str filled:int], catalog:dict)
        -> dict{lines:list[dict sku:str filled:int unit:Decimal total:Decimal],
                subtotal:Decimal, tax:Decimal, shipping:Decimal, total:Decimal}
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% bulk discount
FREE_PREFIX = "GIFT-"          # rule o1: GIFT-* skus are free
SHIP_FEE = Decimal("5.00")
SHIP_BELOW = Decimal("50.00")


def _q(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return _q(Decimal(catalog[sku]["price"]))


def price_order(lines, catalog):
    priced = []
    subtotal = Decimal("0.00")
    for ln in lines:
        sku = ln["sku"]
        filled = int(ln["filled"])
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _q(total)
        subtotal += total
        priced.append({"sku": sku, "filled": filled, "unit": unit, "total": total})

    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    shipping = SHIP_FEE if Decimal("0") < subtotal < SHIP_BELOW else Decimal("0.00")
    shipping = _q(shipping)
    total = _q(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
