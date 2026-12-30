from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # Any sku starting with GIFT- is free.
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    priced = []
    subtotal = ZERO
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced.append({"sku": sku, "filled": filled, "unit": unit, "total": total})

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if ZERO < subtotal < SHIPPING_THRESHOLD else ZERO
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
