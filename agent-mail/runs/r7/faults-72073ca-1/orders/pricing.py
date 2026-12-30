"""Pricing for the orders package.

price_order(lines, catalog) -> dict
  lines:   list of dicts with at least sku:str and filled:int (allocated quantity)
  catalog: {sku: {"name": str, "price": "12.50"}}
  returns: {"lines": [{"sku", "name", "filled", "unit_price", "line_total"}],
            "subtotal", "tax", "shipping", "total"}  (money as 2-place decimal strings)
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return ZERO
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    priced = []
    subtotal = ZERO
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_THRESHOLD:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced.append({
            "sku": sku,
            "name": catalog.get(sku, {}).get("name", sku),
            "filled": filled,
            "unit_price": _cents(unit),
            "line_total": total,
        })
    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if ZERO < subtotal < SHIPPING_LIMIT else ZERO
    shipping = _cents(shipping)
    total = _cents(subtotal + tax + shipping)
    return {
        "lines": [
            {**p, "unit_price": str(p["unit_price"]), "line_total": str(p["line_total"])}
            for p in priced
        ],
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
