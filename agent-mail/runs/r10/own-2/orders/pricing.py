from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    """Unit price: SKUs starting with GIFT- are free, otherwise the catalog price."""
    if sku.startswith("GIFT-"):
        return _cents(0)
    return _cents(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Line total in cents: filled * unit price, 20% off when filled >= 10."""
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price allocated lines (using FILLED qty) and compute the order totals."""
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        unit = _unit_price(line["sku"], catalog)
        total = price_line(line["sku"], line["filled"], catalog)
        subtotal += total
        out = dict(line)
        out["unit"] = unit
        out["total"] = total
        priced.append(out)

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = _cents(0)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
