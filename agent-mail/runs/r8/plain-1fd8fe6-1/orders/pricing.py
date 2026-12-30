from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_MULT = Decimal("0.80")
TAX_RATE = Decimal("0.0825")


def _q(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_orders(lines, catalog):
    """Price filled lines and group them by order.

    lines: list of dicts with order, sku, filled (extra keys are kept).
    Returns {order_id: {lines, subtotal, tax, shipping, total}} with money as 2-decimal strings.
    """
    grouped = {}
    for line in lines:
        filled = line["filled"]
        unit = _unit_price(line["sku"], catalog)
        total = Decimal(filled) * unit
        if filled >= 10:
            total *= BULK_MULT
        total = _q(total)
        priced = dict(line)
        priced["unit"] = str(_q(unit))
        priced["line_total"] = str(total)
        entry = grouped.setdefault(line["order"], {"lines": [], "subtotal": Decimal("0.00")})
        entry["lines"].append(priced)
        entry["subtotal"] += total

    result = {}
    for order_id, entry in grouped.items():
        subtotal = _q(entry["subtotal"])
        tax = _q(subtotal * TAX_RATE)
        if Decimal("0") < subtotal < Decimal("50.00"):
            shipping = Decimal("5.00")
        else:
            shipping = Decimal("0.00")
        total = _q(subtotal + tax + shipping)
        result[order_id] = {
            "lines": entry["lines"],
            "subtotal": str(subtotal),
            "tax": str(tax),
            "shipping": str(shipping),
            "total": str(total),
        }
    return result
