from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
FREE_PREFIX = "GIFT-"


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku, filled, catalog):
    """Return (unit, total) as Decimals for one line, priced on filled qty."""
    if sku.startswith(FREE_PREFIX):
        unit = Decimal("0.00")
    else:
        unit = Decimal(catalog[sku]["price"])
    total = Decimal(filled) * unit
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _q(unit), _q(total)


def price_order(lines, catalog):
    """lines: list of dicts with sku and filled (int).
    Returns dict with lines (each adds unit and total), subtotal, tax, shipping, total."""
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        unit, total = price_line(line["sku"], line["filled"], catalog)
        priced.append({"sku": line["sku"], "filled": line["filled"],
                       "unit": unit, "total": total})
        subtotal += total
    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < Decimal("50.00"):
        shipping = Decimal("5.00")
    else:
        shipping = Decimal("0.00")
    total = _q(subtotal + tax + shipping)
    return {"lines": priced, "subtotal": subtotal, "tax": tax,
            "shipping": shipping, "total": total}
