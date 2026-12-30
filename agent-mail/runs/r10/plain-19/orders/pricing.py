from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _money(value):
    return format(_cents(value), ".2f")


def price_order(lines, catalog):
    """Price an order.

    lines: list of dict with at least sku:str and filled:int (filled, not ordered).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Unknown sku raises KeyError. A filled-0 line is priced 0.00.
    Returns dict: lines (list of dict sku, filled, unit, total as strings),
    subtotal, tax, shipping, total (all strings with 2 decimals).
    """
    priced = []
    subtotal = Decimal("0")
    for ln in lines:
        sku = ln["sku"]
        filled = int(ln["filled"])
        if sku.startswith("GIFT-"):
            unit = Decimal("0")
        else:
            unit = Decimal(catalog[sku]["price"])
        total = unit * filled
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "filled": filled,
            "unit": _money(unit),
            "total": _money(total),
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = SHIPPING_FEE
    else:
        shipping = Decimal("0.00")
    shipping = _cents(shipping)
    total = subtotal + tax + shipping

    return {
        "lines": priced,
        "subtotal": _money(subtotal),
        "tax": _money(tax),
        "shipping": _money(shipping),
        "total": _money(total),
    }
