"""Pricing: price lines and orders with exact decimal arithmetic."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _fmt(value):
    return f"{_cents(value):.2f}"


def price_line(sku, filled, catalog):
    """Price one line by its filled quantity.

    Returns {"sku": str, "qty": int, "unit": str, "total": str}.
    """
    if sku.startswith("GIFT-"):
        unit = Decimal("0.00")
    else:
        unit = Decimal(catalog[sku]["price"])
    total = Decimal(filled) * unit
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    total = _cents(total)
    return {"sku": sku, "qty": filled, "unit": _fmt(unit), "total": _fmt(total)}


def price_order(lines, catalog):
    """Price an order from priced-or-allocated lines.

    `lines` is a list of dicts with "sku" and "filled" (int). Each line is
    priced with price_line. Returns
    {"lines": list[dict], "subtotal": str, "tax": str, "shipping": str, "total": str}.
    All money values are 2-decimal strings.
    """
    priced = [price_line(l["sku"], l["filled"], catalog) for l in lines]
    subtotal = _cents(sum((Decimal(p["total"]) for p in priced), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < FREE_SHIPPING_AT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    shipping = _cents(shipping)
    total = subtotal + tax + shipping
    return {
        "lines": priced,
        "subtotal": _fmt(subtotal),
        "tax": _fmt(tax),
        "shipping": _fmt(shipping),
        "total": _fmt(total),
    }
