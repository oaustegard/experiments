"""Pricing for orders: exact decimal arithmetic, rounded ROUND_HALF_UP to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")  # 20% off when filled >= 10
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Return the rounded line total (Decimal) for `filled` units of `sku`."""
    total = Decimal(filled) * _unit_price(sku, catalog)
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price(lines, catalog):
    """Line pricing for dave's contract: list of dicts with unit:str and total:str."""
    return [
        {
            "sku": line["sku"],
            "filled": line["filled"],
            "unit": str(_unit_price(line["sku"], catalog)),
            "total": str(price_line(line["sku"], line["filled"], catalog)),
        }
        for line in lines
    ]


def price_order(lines, catalog):
    """Price the filled lines of one order.

    lines: list of dicts with "sku" (str) and "filled" (int).
    Returns dict with:
        lines: list of dicts sku, filled, unit (Decimal), total (Decimal)
        subtotal, tax, shipping, total: Decimal
    """
    priced = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        total = price_line(sku, filled, catalog)
        priced.append({"sku": sku, "filled": filled, "unit": unit, "total": total})
        subtotal += total
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < FREE_SHIPPING_AT else Decimal("0.00")
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": _cents(shipping),
        "total": total,
    }
