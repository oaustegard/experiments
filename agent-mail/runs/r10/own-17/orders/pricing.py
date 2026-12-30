"""Pricing: price allocated order lines into per-order totals.

Interface:
    price(lines, catalog) -> list of order dicts

    lines   : list of dict with keys order:str, sku:str, filled:int (extra keys ignored)
    catalog : {sku: {"name": str, "price": "12.50"}}

    Returns one dict per order, in first-occurrence order of the order id:
        {"order": str,
         "lines": [{"sku": str, "name": str, "qty": int, "unit": Decimal, "total": Decimal}, ...],
         "subtotal": Decimal, "tax": Decimal, "shipping": Decimal, "total": Decimal}
    Lines keep their input order. qty is the filled quantity. All money is
    Decimal quantized to cents, ROUND_HALF_UP.
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off for filled >= 10
FREE_PREFIX = "GIFT-"          # rule o1: GIFT- skus have unit price 0.00
SHIP_FEE = Decimal("5.00")
SHIP_BELOW = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(str(catalog[sku]["price"]))


def _price_line(sku, filled, catalog):
    unit = _unit_price(sku, catalog)
    total = Decimal(filled) * unit
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return {
        "sku": sku,
        "name": catalog[sku]["name"],
        "qty": filled,
        "unit": _cents(unit),
        "total": _cents(total),
    }


def _price_order(order, lines, catalog):
    priced = [_price_line(l["sku"], l["filled"], catalog) for l in lines]
    subtotal = _cents(sum((l["total"] for l in priced), Decimal("0")))
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIP_FEE if Decimal("0") < subtotal < SHIP_BELOW else Decimal("0.00")
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "order": order,
        "lines": priced,
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
    }


def price(lines, catalog):
    groups = {}
    for line in lines:
        groups.setdefault(line["order"], []).append(line)
    return [_price_order(order, group, catalog) for order, group in groups.items()]
