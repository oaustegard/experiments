from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")


def _money(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def price_line(unit_price, filled):
    """Line total as a 2dp decimal string. Bulk discount 20% when filled >= 10."""
    total = Decimal(unit_price) * int(filled)
    if int(filled) >= 10:
        total = total * Decimal("0.80")
    return str(_money(total))


def price_order(lines, catalog):
    """Price the filled quantities of an order.

    lines: list of dicts with sku:str filled:int (other keys pass through).
    catalog: {sku: {"name": str, "price": "12.50"}}.
    Returns dict with lines (each input dict plus line_total:str), and
    subtotal, tax, shipping, total as 2dp decimal strings.
    """
    priced = []
    subtotal = Decimal("0")
    for line in lines:
        sku = line["sku"]
        if sku.startswith("GIFT-"):
            unit_price = "0.00"  # rule o1: GIFT- skus are free
        else:
            unit_price = catalog[sku]["price"]
        line_total = Decimal(price_line(unit_price, line["filled"]))
        subtotal += line_total
        out = dict(line)
        out["line_total"] = str(_money(line_total))
        priced.append(out)

    subtotal = _money(subtotal)
    tax = _money(subtotal * Decimal("0.0825"))
    shipping = Decimal("5.00") if Decimal("0") < subtotal < Decimal("50.00") else Decimal("0.00")
    total = _money(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": str(subtotal),
        "tax": str(tax),
        "shipping": str(shipping),
        "total": str(total),
    }
