from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return _cents(catalog[sku]["price"])


def price_order(lines, catalog):
    """Price the filled quantities of an order.

    lines: list of dicts with 'sku' (str) and 'filled' (int), in order.
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns {lines: [{sku, filled, unit_price, total}], subtotal, tax, shipping, total}
    where every money value is a 2-decimal string.
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        if filled <= 0:
            total = Decimal("0.00")
        else:
            total = unit * filled
            if filled >= BULK_THRESHOLD:
                total = total * BULK_FACTOR
            total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit_price": str(unit),
            "total": str(total),
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = Decimal("0.00")
    total = _cents(subtotal + tax + shipping)

    return {
        "lines": priced,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
