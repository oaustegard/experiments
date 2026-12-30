from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_MULTIPLIER = Decimal("0.80")
FREE_PREFIX = "GIFT-"
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_CUTOFF = Decimal("50.00")


def _cents(value):
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, catalog):
    if sku.startswith(FREE_PREFIX):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price(lines, catalog):
    """Price each line by its FILLED quantity.

    Returns a list of dicts with n, order, sku, name, filled, backorder,
    unit (2dp string) and total (2dp string).
    """
    priced = []
    for line in lines:
        sku = line["sku"]
        filled = line["filled"]
        unit = _unit_price(sku, catalog)
        total = unit * filled
        if filled >= BULK_THRESHOLD:
            total = total * BULK_MULTIPLIER
        total = _cents(total)
        item = dict(line)
        item.update({
            "name": catalog[sku]["name"],
            "unit": str(_cents(unit)),
            "total": str(total),
        })
        priced.append(item)
    return priced


def totals(priced):
    """Compute per-order subtotal, tax, shipping and total.

    Returns {order: {subtotal, tax, shipping, total}} as 2dp strings,
    orders in first-seen order.
    """
    subtotals = {}
    for line in priced:
        order = line["order"]
        subtotals[order] = subtotals.get(order, Decimal("0")) + Decimal(line["total"])

    result = {}
    for order, subtotal in subtotals.items():
        subtotal = _cents(subtotal)
        tax = _cents(subtotal * TAX_RATE)
        if Decimal("0") < subtotal < FREE_SHIPPING_CUTOFF:
            shipping = SHIPPING_FEE
        else:
            shipping = Decimal("0.00")
        shipping = _cents(shipping)
        total = _cents(subtotal + tax + shipping)
        result[order] = {
            "subtotal": str(subtotal),
            "tax": str(tax),
            "shipping": str(shipping),
            "total": str(total),
        }
    return result
