"""Pricing for orders: line totals and order summaries.

Contract:
    price(lines:list[dict n:int order:str sku:str filled:int], catalog:dict)
        -> (priced:list[dict n:int order:str sku:str filled:int unit:Decimal total:Decimal],
            summary:dict[order:str -> dict subtotal:Decimal tax:Decimal shipping:Decimal total:Decimal])

All money is exact Decimal, rounded ROUND_HALF_UP to cents.
"""

from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def _line_total(filled, unit):
    total = Decimal(filled) * unit
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _q(total)


def price(lines, catalog):
    priced = []
    summary = {}
    for line in lines:
        unit = _unit_price(line["sku"], catalog)
        total = _line_total(line["filled"], unit)
        priced.append({
            "n": line["n"],
            "order": line["order"],
            "sku": line["sku"],
            "filled": line["filled"],
            "unit": unit,
            "total": total,
        })
        entry = summary.setdefault(line["order"], {"subtotal": Decimal("0.00")})
        entry["subtotal"] += total

    for order, entry in summary.items():
        subtotal = _q(entry["subtotal"])
        tax = _q(subtotal * TAX_RATE)
        if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
            shipping = SHIPPING_FEE
        else:
            shipping = Decimal("0.00")
        summary[order] = {
            "subtotal": subtotal,
            "tax": tax,
            "shipping": _q(shipping),
            "total": _q(subtotal + tax + shipping),
        }
    return priced, summary
