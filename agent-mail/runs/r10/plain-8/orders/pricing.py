"""Pricing for filled order lines. All money is exact Decimal, rounded ROUND_HALF_UP to cents.

Contract:
    price_line(sku:str, filled:int, catalog:dict) -> Decimal
        line total rounded to cents; filled >= 10 gets 20% off; GIFT-* skus are free.
        KeyError if sku not in catalog.
    price_order(lines:list[dict sku:str filled:int], catalog:dict)
        -> dict(lines:list[dict sku:str filled:int unit:Decimal total:Decimal],
                subtotal:Decimal, tax:Decimal, shipping:Decimal, total:Decimal)
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")
BULK_MIN = 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_UNDER = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    price = Decimal(catalog[sku]["price"])  # KeyError if unknown
    if sku.startswith("GIFT-"):
        return ZERO
    return price


def price_line(sku, filled, catalog):
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_MIN:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    priced = []
    subtotal = ZERO
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        unit = _cents(_unit_price(sku, catalog))
        total = price_line(sku, filled, catalog)
        priced.append({"sku": sku, "filled": filled, "unit": unit, "total": total})
        subtotal += total
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if ZERO < subtotal < SHIPPING_UNDER else ZERO
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
