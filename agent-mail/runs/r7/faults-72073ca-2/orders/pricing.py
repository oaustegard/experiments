from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_MULTIPLIER = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")
ZERO = Decimal("0.00")


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Line total for one line, rounded to cents."""
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_MULTIPLIER
    return _q(total)


def price_order(lines, catalog):
    """Price an order.

    lines: list of dicts with keys sku (str) and filled (int).
    Returns dict with line_totals (list of Decimal, input order),
    subtotal, tax, shipping, total (all Decimal, quantized to 0.01).
    """
    line_totals = [price_line(line["sku"], line["filled"], catalog) for line in lines]
    subtotal = _q(sum(line_totals, ZERO))
    tax = _q(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if ZERO < subtotal < FREE_SHIPPING_AT else ZERO
    total = _q(subtotal + tax + shipping)
    return {
        "line_totals": line_totals,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": _q(shipping),
        "total": total,
    }
