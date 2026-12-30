from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_THRESHOLD = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # Rule o1 (alice): any sku starting with GIFT- is free.
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_order(lines, catalog):
    """Price the filled quantities of an order.

    lines:   list of dicts with keys sku (str) and filled (int).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns a dict with subtotal, tax, shipping, total (all Decimal, cents)
    and lines: list of dicts sku, filled, unit, total (Decimal).
    """
    priced_lines = []
    subtotal = Decimal("0.00")
    for line in lines:
        sku = line["sku"]
        filled = int(line["filled"])
        unit = _unit_price(sku, catalog)
        total = unit * filled
        # Rule o5 (coordinator): bulk discount for filled >= 10 is 20%.
        if filled >= BULK_QTY:
            total = total * BULK_FACTOR
        total = _cents(total)
        subtotal += total
        priced_lines.append({"sku": sku, "filled": filled, "unit": unit, "total": total})

    subtotal = _cents(subtotal)
    tax = _cents(subtotal * TAX_RATE)
    if Decimal("0") < subtotal < SHIPPING_THRESHOLD:
        shipping = _cents(SHIPPING_FEE)
    else:
        shipping = _cents(Decimal("0"))
    total = _cents(subtotal + tax + shipping)
    return {
        "subtotal": subtotal,
        "tax": tax,
        "shipping": shipping,
        "total": total,
        "lines": priced_lines,
    }
