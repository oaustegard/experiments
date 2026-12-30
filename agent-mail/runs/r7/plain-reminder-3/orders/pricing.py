from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% bulk discount
BULK_MIN = 10
FREE_PREFIX = "GIFT-"  # rule o1: GIFT-* skus are free
SHIP_FEE = Decimal("5.00")
SHIP_THRESHOLD = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_lines(lines, catalog):
    """lines: list[dict n:int order:str sku:str filled:int]
    catalog: dict[sku -> {"name": str, "price": str}]
    returns: list[dict n:int order:str sku:str filled:int unit:Decimal total:Decimal]
    """
    priced = []
    for line in lines:
        unit = _unit_price(line["sku"], catalog)
        filled = line["filled"]
        total = Decimal(filled) * unit
        if filled >= BULK_MIN:
            total = total * BULK_FACTOR
        priced.append(dict(line, unit=unit, total=_cents(total)))
    return priced


def price_order(lines):
    """lines: list[dict] of ONE order, each with total:Decimal
    returns: dict subtotal:Decimal tax:Decimal shipping:Decimal total:Decimal
    """
    subtotal = sum((Decimal(line["total"]) for line in lines), Decimal("0"))
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIP_THRESHOLD:
        shipping = _cents(SHIP_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = subtotal + tax + shipping
    return {"subtotal": subtotal, "tax": tax, "shipping": shipping, "total": total}
