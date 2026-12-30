from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
ZERO = Decimal("0.00")
TAX_RATE = Decimal("0.0825")
BULK_QTY = 10
BULK_FACTOR = Decimal("0.80")
SHIP_FEE = Decimal("5.00")
FREE_SHIP_AT = Decimal("50.00")
FREE_PREFIX = "GIFT-"


def _q(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku, item):
    if sku.startswith(FREE_PREFIX):
        return ZERO
    return _q(Decimal(item["price"]))


def _line_total(unit, filled):
    total = unit * filled
    if filled >= BULK_QTY:
        total = total * BULK_FACTOR
    return _q(total)


def price_lines(alloc, catalog):
    """alloc: list of dict(order, sku, filled, backorder, ...).
    Returns list of dict(order, sku, name, filled, backorder, unit, total),
    unit and total are 2-dp strings. Priced on FILLED quantity."""
    priced = []
    for line in alloc:
        sku = line["sku"]
        item = catalog[sku]
        filled = line["filled"]
        unit = _unit_price(sku, item)
        priced.append({
            "order": line["order"],
            "sku": sku,
            "name": item["name"],
            "filled": filled,
            "backorder": line["backorder"],
            "unit": str(unit),
            "total": str(_line_total(unit, filled)),
        })
    return priced


def order_totals(priced):
    """priced: output of price_lines. Returns dict order -> dict(subtotal, tax,
    shipping, total), all 2-dp strings. Order keys in first-occurrence order."""
    subtotals = {}
    for line in priced:
        subtotals[line["order"]] = subtotals.get(line["order"], ZERO) + Decimal(line["total"])

    result = {}
    for order, raw_sub in subtotals.items():
        subtotal = _q(raw_sub)
        tax = _q(subtotal * TAX_RATE)
        shipping = SHIP_FEE if ZERO < subtotal < FREE_SHIP_AT else ZERO
        total = subtotal + tax + shipping
        result[order] = {
            "subtotal": str(subtotal),
            "tax": str(tax),
            "shipping": str(_q(shipping)),
            "total": str(_q(total)),
        }
    return result
