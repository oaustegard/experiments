from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULTIPLIER = Decimal("0.80")  # 20% off when filled >= 10
BULK_MIN_QTY = 10
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_MIN = Decimal("50.00")


def _q(amount):
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # Any sku starting with GIFT- is free, whatever the catalog says.
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Return (unit, total) for one line, both Decimal rounded to cents."""
    filled = int(filled)
    unit = _q(_unit_price(sku, catalog))
    total = unit * filled
    if filled >= BULK_MIN_QTY:
        total = total * BULK_MULTIPLIER
    return unit, _q(total)


def price_order(allocated, catalog):
    """Price allocated lines (filled quantity) into an order summary.

    Returns a dict:
      lines: list of dict sku, filled, unit (Decimal), total (Decimal)
      subtotal, tax, shipping, total: Decimal rounded to cents
    """
    lines = []
    subtotal = Decimal("0.00")
    for line in allocated:
        sku = line["sku"]
        filled = int(line["filled"])
        unit, total = price_line(sku, filled, catalog)
        lines.append({"sku": sku, "filled": filled, "unit": unit, "total": total})
        subtotal += total

    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_MIN:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    total = _q(subtotal + tax + shipping)

    return {
        "lines": lines,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
