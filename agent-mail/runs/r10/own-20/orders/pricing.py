from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: bulk discount is 20%
FREE_PREFIX = "GIFT-"          # rule o1: GIFT- skus are free


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_lines(allocs, catalog):
    """Price each allocated line by its FILLED quantity.

    allocs: list of dicts with sku:str, filled:int
    returns: list of dicts sku, filled, unit:Decimal, total:Decimal (same order)
    """
    priced = []
    for line in allocs:
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        total = Decimal(filled) * unit
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": _cents(unit),
            "total": _cents(total),
        })
    return priced


def price_order(priced):
    """Totals for one order.

    priced: list of dicts with total:Decimal
    returns: dict subtotal, tax, shipping, total (all Decimal, cents)
    """
    subtotal = _cents(sum((Decimal(p["total"]) for p in priced), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < Decimal("50.00"):
        shipping = _cents("5.00")
    else:
        shipping = _cents("0.00")
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
