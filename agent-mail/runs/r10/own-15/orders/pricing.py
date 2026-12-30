from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIP_FEE = Decimal("5.00")
FREE_SHIP_AT = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def line_total(sku, filled, catalog):
    total = unit_price(sku, catalog) * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    priced = []
    subtotal = ZERO
    for line in lines:
        filled = line["filled"]
        item = dict(line)
        item["unit"] = unit_price(line["sku"], catalog)
        item["total"] = line_total(line["sku"], filled, catalog)
        subtotal += item["total"]
        priced.append(item)
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIP_FEE if ZERO < subtotal < FREE_SHIP_AT else ZERO
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
