from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_MULT = Decimal("0.80")
SHIP_FEE = Decimal("5.00")
ZERO = Decimal("0.00")


def _q(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _line_total(filled, unit):
    total = Decimal(filled) * unit
    if filled >= 10:
        total = total * BULK_MULT
    return _q(total)


def price(lines, catalog):
    """Price filled order lines.

    lines: list of dict n:int order:str sku:str filled:int
    catalog: {sku: {"name": str, "price": "12.50"}}
    returns: list of dict order:str lines:list[dict n sku filled unit:Decimal total:Decimal]
             subtotal:Decimal tax:Decimal shipping:Decimal total:Decimal
             (one per order, in first-appearance order)
    """
    orders = {}
    for line in lines:
        order = line["order"]
        if order not in orders:
            orders[order] = []
        filled = int(line["filled"])
        if line["sku"].startswith("GIFT-"):
            unit = ZERO
        else:
            unit = _q(catalog[line["sku"]]["price"])
        if filled <= 0:
            total = ZERO
        else:
            total = _line_total(filled, unit)
        orders[order].append({
            "n": line["n"],
            "sku": line["sku"],
            "filled": filled,
            "unit": unit,
            "total": total,
        })

    result = []
    for order, priced in orders.items():
        subtotal = sum((l["total"] for l in priced), ZERO)
        tax = _q(subtotal * TAX_RATE)
        shipping = SHIP_FEE if ZERO < subtotal < Decimal("50.00") else ZERO
        total = subtotal + tax + shipping
        result.append({
            "order": order,
            "lines": priced,
            "subtotal": _q(subtotal),
            "tax": tax,
            "shipping": _q(shipping),
            "total": _q(total),
        })
    return result
