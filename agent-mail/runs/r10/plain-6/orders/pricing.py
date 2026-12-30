"""Pricing for order lines and whole orders. All money is exact Decimal, rounded to cents (ROUND_HALF_UP)."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off for filled >= 10
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")
GIFT_PREFIX = "GIFT-"  # rule o1: GIFT-* skus are free


def _cents(amount):
    return Decimal(amount).quantize(CENT, rounding=ROUND_HALF_UP)


def unit_price(sku, catalog):
    """Unit price as Decimal. GIFT-* skus are free (0.00)."""
    if sku.startswith(GIFT_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Line total for `filled` units of `sku`, rounded to cents."""
    total = unit_price(sku, catalog) * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price an order.

    lines: list of dicts with keys sku:str, filled:int (filled quantity only).
    Returns dict with subtotal, tax, shipping, total (Decimal, cents) and
    lines: list of dicts sku, filled, unit_price, line_total.
    """
    priced_lines = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        lt = price_line(sku, filled, catalog)
        priced_lines.append({
            "sku": sku,
            "filled": filled,
            "unit_price": unit_price(sku, catalog),
            "line_total": lt,
        })
        subtotal += lt

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = Decimal("0.00")
    total = _cents(subtotal + tax + shipping)

    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
        "lines": priced_lines,
    }
