from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
ZERO = Decimal("0")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # Rule o1: any sku starting with GIFT- is free.
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price(lines, catalog):
    """Price filled order lines.

    lines: list of dict with sku:str, filled:int (in order).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict with:
      lines: list (same order) of dict sku, filled, unit_price (str), line_total (str)
      subtotal, tax, shipping, total: 2-dp str
    """
    priced = []
    subtotal = ZERO
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = Decimal(filled) * unit
        # Rule o5: bulk discount for filled >= 10 is 20% (x0.80).
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit_price": str(_cents(unit)),
            "line_total": str(total),
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if ZERO < subtotal < SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(ZERO)
    total = subtotal + tax + shipping

    return {
        "lines": priced,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(_cents(total)),
    }
