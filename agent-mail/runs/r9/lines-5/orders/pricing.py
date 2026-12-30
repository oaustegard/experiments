from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_FACTOR = Decimal("0.80")
BULK_MIN_QTY = 10
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value):
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    """Unit price for sku as Decimal; GIFT- skus are free (0.00)."""
    if sku.startswith("GIFT-"):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Line total for `filled` units of `sku`, rounded to cents."""
    unit = unit_price(sku, catalog)
    total = unit * filled
    if filled >= BULK_MIN_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price an order from its filled lines.

    lines: list of dicts with keys sku, filled.
    Returns dict with line_totals (list of Decimal, same order as lines),
    subtotal, tax, shipping, total (all Decimal, quantized to cents).
    """
    line_totals = [price_line(line["sku"], line["filled"], catalog) for line in lines]
    subtotal = _cents(sum(line_totals, ZERO))
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if ZERO < subtotal < FREE_SHIPPING_AT else ZERO
    total = _cents(subtotal + tax + shipping)
    return {
        "line_totals": line_totals,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
