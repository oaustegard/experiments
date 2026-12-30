"""Price order lines and orders. All money is exact Decimal, rounded HALF_UP to cents."""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULTIPLIER = Decimal("0.80")  # 20% off for filled >= 10
BULK_THRESHOLD = 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(sku, filled, catalog):
    """Price one line using the FILLED quantity.

    Returns dict(sku, name, unit, filled, total) with unit and total as 2-decimal strings.
    """
    entry = catalog.get(sku, {})
    name = entry.get("name", "")
    if sku.startswith("GIFT-"):
        unit = Decimal("0")  # free items, whatever the catalog says
    else:
        unit = Decimal(entry["price"])
    total = unit * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_MULTIPLIER
    total = _q(total)
    return {
        "sku": sku,
        "name": name,
        "unit": str(_q(unit)),
        "filled": filled,
        "total": str(total),
    }


def price_order(lines):
    """Price an order from its price_line outputs.

    Returns dict(subtotal, tax, shipping, total) as 2-decimal strings.
    """
    subtotal = _q(sum((Decimal(line["total"]) for line in lines), Decimal("0")))
    tax = _q(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_LIMIT:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0")
    shipping = _q(shipping)
    total = _q(subtotal + tax + shipping)
    return {
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
