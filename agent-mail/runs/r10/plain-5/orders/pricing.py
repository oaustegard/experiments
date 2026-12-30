from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")
BULK_MIN = 10


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_lines(lines, catalog):
    """Price each line. Returns one dict per input line, same order."""
    priced = []
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        if sku.startswith("GIFT-"):
            unit = Decimal("0.00")
        else:
            unit = Decimal(catalog[sku]["price"])
        total = Decimal(filled) * unit
        if filled >= BULK_MIN:
            total = total * BULK_FACTOR
        priced.append({
            "n": line["n"],
            "order": line["order"],
            "sku": sku,
            "filled": filled,
            "unit": unit,
            "total": _cents(total),
        })
    return priced


def price_order(priced):
    """Totals for one order's priced lines."""
    subtotal = _cents(sum((line["total"] for line in priced), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < Decimal("50.00"):
        shipping = Decimal("5.00")
    else:
        shipping = Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
