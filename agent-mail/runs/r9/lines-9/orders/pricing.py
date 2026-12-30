"""Pricing for order lines and whole orders. All money is exact Decimal, ROUND_HALF_UP to cents."""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MIN_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_THRESHOLD = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(amount):
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def line_total(unit, filled):
    """Total for one line: filled * unit, bulk discount when filled >= 10, rounded to cents."""
    if filled <= 0:
        return ZERO
    total = unit * filled
    if filled >= BULK_MIN_QTY:
        total = total * BULK_FACTOR
    return _cents(total)


def price_order(lines, catalog):
    """Price a list of filled lines.

    lines:   list of dicts with keys sku:str, filled:int (filled quantity, not ordered)
    catalog: {sku: {"name": str, "price": "12.50"}}

    Returns dict:
      lines:    list of dicts sku:str name:str filled:int unit:Decimal total:Decimal
      subtotal: Decimal
      tax:      Decimal
      shipping: Decimal
      total:    Decimal
    """
    priced = []
    subtotal = ZERO
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        item = catalog[sku]
        if sku.startswith("GIFT-"):
            unit = ZERO
        else:
            unit = Decimal(str(item["price"]))
        total = line_total(unit, filled)
        subtotal += total
        priced.append({
            "sku": sku,
            "name": item["name"],
            "filled": filled,
            "unit": unit,
            "total": total,
        })

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if ZERO < subtotal < FREE_SHIPPING_THRESHOLD:
        shipping = SHIPPING_FEE
    else:
        shipping = ZERO
    total = _cents(subtotal + tax + shipping)

    return {
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }
