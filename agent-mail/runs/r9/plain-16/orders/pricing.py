from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIP_FEE = Decimal("5.00")
SHIP_BELOW = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_order(lines, catalog):
    """Price filled order lines.

    lines:   list of dicts with n:int, sku:str, filled:int (filled quantity only).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict with:
      lines:    list of dicts n:int sku:str filled:int unit:Decimal total:Decimal
      subtotal, tax, shipping, total: Decimal (cents)
    """
    priced = []
    subtotal = ZERO
    for line in lines:
        filled = int(line["filled"])
        if line["sku"].startswith("GIFT-"):
            unit = ZERO
        else:
            unit = _cents(catalog[line["sku"]]["price"])
        if filled <= 0:
            total = ZERO
        else:
            total = Decimal(filled) * unit
            if filled >= BULK_QTY:
                total = total * BULK_FACTOR
            total = _cents(total)
        priced.append({
            "n": line["n"],
            "sku": line["sku"],
            "filled": filled,
            "unit": unit,
            "total": total,
        })
        subtotal += total

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIP_FEE if ZERO < subtotal < SHIP_BELOW else ZERO
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
