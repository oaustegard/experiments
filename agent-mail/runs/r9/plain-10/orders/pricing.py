from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_MULTIPLIER = Decimal("0.80")  # rule o5: 20% bulk discount
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    # rule o1: any sku starting with GIFT- is free
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Line total for `filled` units of `sku`, rounded to cents."""
    total = Decimal(filled) * _unit_price(sku, catalog)
    if filled >= BULK_THRESHOLD:
        total = total * BULK_MULTIPLIER
    return _cents(total)


def price(lines, catalog):
    """Price allocated lines grouped into orders.

    lines: list of dict with order, sku, filled (filled quantity only).
    Returns a list of order dicts in first-appearance order:
      {order, lines: [{sku, name, unit_price, filled, line_total}],
       subtotal, tax, shipping, total}
    All money values are Decimal rounded to cents.
    """
    grouped = {}
    for line in lines:
        grouped.setdefault(line["order"], []).append(line)

    orders = []
    for order_id, order_lines in grouped.items():
        priced_lines = []
        for line in order_lines:
            sku = line["sku"]
            filled = line["filled"]
            priced_lines.append({
                "sku": sku,
                "name": catalog[sku]["name"],
                "unit_price": _cents(_unit_price(sku, catalog)),
                "filled": filled,
                "line_total": price_line(sku, filled, catalog),
            })
        subtotal = _cents(sum((l["line_total"] for l in priced_lines), Decimal("0")))
        tax = _cents(subtotal * TAX_RATE)
        shipping = SHIPPING_FEE if Decimal("0") < subtotal < SHIPPING_LIMIT else Decimal("0.00")
        shipping = _cents(shipping)
        total = _cents(subtotal + tax + shipping)
        orders.append({
            "order": order_id,
            "lines": priced_lines,
            "subtotal": subtotal,
            "tax": tax,
            "shipping": shipping,
            "total": total,
        })
    return orders
