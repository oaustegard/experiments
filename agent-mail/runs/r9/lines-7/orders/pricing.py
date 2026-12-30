"""Pricing for orders.

Contract:
    price_order(lines:list[dict sku:str filled:int], catalog:dict) -> dict
        {lines:list[dict sku:str unit:str total:str], subtotal:str, tax:str,
         shipping:str, total:str}
    All money values are 2-decimal strings. Lines keep input order.
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")  # rule o5: filled >= 10 gets 20% off
FREE_PREFIX = "GIFT-"          # rule o1: GIFT-* skus have unit price 0.00
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _q(value):
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return _q(Decimal(catalog[sku]["price"]))


def _line_total(sku, filled, catalog):
    total = _unit_price(sku, catalog) * filled
    if filled >= 10:
        total = total * BULK_FACTOR
    return _q(total)


def price_order(lines, catalog):
    priced = []
    subtotal = Decimal("0")
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        total = _line_total(sku, filled, catalog)
        priced.append({"sku": sku, "unit": str(unit), "total": str(total)})
        subtotal += total

    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    total = _q(subtotal + tax + shipping)

    return {
        "lines": priced,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
