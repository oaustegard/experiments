"""Pricing: price order lines and compute order totals.

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""
from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_AT = Decimal("50.00")
ZERO = Decimal("0.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def price(orders: list, catalog: dict) -> list:
    """Price each order.

    orders: list of {"order": str, "lines": [{"sku": str, "filled": int}, ...]}
    catalog: {sku: {"name": str, "price": "12.50"}}
    Returns, in input order, one dict per order:
        {"order": str,
         "lines": [{"sku", "name", "filled", "unit": Decimal, "total": Decimal}, ...],
         "subtotal": Decimal, "tax": Decimal, "shipping": Decimal, "total": Decimal}
    Lines with filled 0 are priced at 0.00 and kept.
    """
    result = []
    for order in orders:
        priced_lines = []
        subtotal = ZERO
        for line in order["lines"]:
            sku = line["sku"]
            filled = int(line["filled"])
            if sku.startswith("GIFT-"):
                unit = ZERO
            else:
                unit = Decimal(catalog[sku]["price"])
            total = Decimal(filled) * unit
            if filled >= BULK_QTY:
                total = total * BULK_FACTOR
            total = _cents(total)
            subtotal += total
            priced_lines.append({
                "sku": sku,
                "name": catalog[sku]["name"],
                "filled": filled,
                "unit": unit,
                "total": total,
            })
        subtotal = _cents(subtotal)
        tax = _cents(subtotal * TAX_RATE)
        shipping = SHIPPING_FEE if ZERO < subtotal < FREE_SHIPPING_AT else ZERO
        total_due = _cents(subtotal + tax + shipping)
        result.append({
            "order": order["order"],
            "lines": priced_lines,
            "subtotal": subtotal,
            "tax": tax,
            "shipping": shipping,
            "total": total_due,
        })
    return result
