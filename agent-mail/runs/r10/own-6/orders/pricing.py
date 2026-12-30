"""Pricing for the orders package.

Contract: price_order(lines, catalog) -> dict
  lines   : list[dict sku:str filled:int]
  catalog : dict[str, {"name": str, "price": str}]
  returns : dict(lines=list[dict sku filled unit_price:Decimal total:Decimal],
                 subtotal:Decimal, tax:Decimal, shipping:Decimal, total:Decimal)
All money is Decimal quantized to 0.01 (ROUND_HALF_UP). Lines keep input order.
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULTIPLIER = Decimal("0.80")  # RULE o5: bulk discount is 20%
BULK_THRESHOLD = 10
FREE_PREFIX = "GIFT-"  # RULE o1: GIFT- skus are free
FREE_SHIPPING_LIMIT = Decimal("50.00")
SHIPPING_FEE = Decimal("5.00")


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def _line_total(filled, unit_price):
    total = filled * unit_price
    if filled >= BULK_THRESHOLD:
        total = total * BULK_MULTIPLIER
    return _q(total)


def price_order(lines, catalog):
    priced = []
    for line in lines:
        filled = int(line["filled"])
        unit = _unit_price(line["sku"], catalog)
        priced.append({
            "sku": line["sku"],
            "filled": filled,
            "unit_price": _q(unit),
            "total": _line_total(filled, unit),
        })

    subtotal = _q(sum((l["total"] for l in priced), Decimal("0")))
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_LIMIT:
        shipping = _q(SHIPPING_FEE)
    else:
        shipping = _q(Decimal("0"))
    total = _q(subtotal + tax + shipping)

    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
