from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _cents(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    """Unit price; skus starting with GIFT- are free."""
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price_line(sku, filled, catalog):
    """Return the rounded line total for `filled` units of `sku`."""
    unit = _unit_price(sku, catalog)
    total = unit * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price_orders(lines, catalog):
    """Price lines grouped by order.

    Returns {order: {subtotal, tax, shipping, total, lines: [...]}}.
    Pricing uses the filled quantity.
    """
    grouped = {}
    for line in lines:
        order = line["order"]
        grouped.setdefault(order, []).append(line)

    result = {}
    for order, order_lines in grouped.items():
        priced = []
        subtotal = Decimal("0.00")
        for line in order_lines:
            unit = _unit_price(line["sku"], catalog)
            line_total = price_line(line["sku"], line["filled"], catalog)
            subtotal += line_total
            priced.append({
                "n": line["n"],
                "sku": line["sku"],
                "filled": line["filled"],
                "unit": unit,
                "line_total": line_total,
            })
        subtotal = _cents(subtotal)
        tax = _cents(subtotal * TAX_RATE)
        if Decimal("0") < subtotal < SHIPPING_LIMIT:
            shipping = SHIPPING_FEE
        else:
            shipping = Decimal("0.00")
        total = subtotal + tax + shipping
        result[order] = {
            "subtotal": subtotal,
            "tax": tax,
            "shipping": shipping,
            "total": total,
            "lines": priced,
        }
    return result
