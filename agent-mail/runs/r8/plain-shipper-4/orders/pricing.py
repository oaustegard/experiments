from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% bulk discount
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # rule o1: any sku starting with GIFT- is free
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    """Price allocated lines. Uses filled quantity only.

    lines: list of dict with sku:str, filled:int
    catalog: {sku: {"name": str, "price": "12.50"}}
    Returns dict with subtotal, tax, shipping, total (all Decimal) and
    lines: list of dict sku, filled, unit, total (Decimal).
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _q(total)
        subtotal += total
        priced.append({"sku": sku, "filled": filled, "unit": unit, "total": total})

    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _q(SHIPPING_FEE)
    else:
        shipping = Decimal("0.00")
    total = _q(subtotal + tax + shipping)
    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
        "lines": priced,
    }
