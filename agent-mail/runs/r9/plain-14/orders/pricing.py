"""Price allocated order lines and orders.

Contract:
    price(lines:list[dict sku:str filled:int], catalog:dict) -> dict{
        lines:list[dict sku:str filled:int unit:Decimal total:Decimal],
        subtotal:Decimal, tax:Decimal, shipping:Decimal, total:Decimal}
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULT = Decimal("0.80")  # bulk discount is 20%
BULK_MIN_QTY = 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price(lines, catalog):
    priced = []
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        if sku.startswith("GIFT-"):
            unit = ZERO
        else:
            unit = Decimal(catalog[sku]["price"])
        total = unit * filled
        if filled >= BULK_MIN_QTY:
            total = total * BULK_MULT
        total = _cents(total)
        priced.append({"sku": sku, "filled": filled, "unit": unit, "total": total})

    subtotal = _cents(sum((l["total"] for l in priced), ZERO))
    tax = _cents(subtotal * TAX_RATE)
    if ZERO < subtotal < SHIPPING_THRESHOLD:
        shipping = SHIPPING_FEE
    else:
        shipping = ZERO
    total = subtotal + tax + shipping

    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": _cents(total),
    }
