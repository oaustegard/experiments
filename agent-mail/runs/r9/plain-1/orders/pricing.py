from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
FREE_PREFIX = "GIFT-"
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    """Price the filled quantities of an order.

    lines: list of dict with sku:str and filled:int (in order).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict with subtotal, tax, shipping, total (Decimal, cents)
    and lines: list of dict sku, filled, unit, line_total (Decimal).
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        raw = filled * unit
        if filled >= BULK_QTY:
            raw = raw * BULK_FACTOR
        line_total = _cents(raw)
        subtotal += line_total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": _cents(unit),
            "line_total": line_total,
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_LIMIT:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
        "lines": priced,
    }
