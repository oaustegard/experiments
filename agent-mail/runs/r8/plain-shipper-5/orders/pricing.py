from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
TAX_RATE = Decimal("0.0825")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")  # rule o5: 20% off when filled >= 10
SHIPPING_FEE = Decimal("5.00")
SHIPPING_LIMIT = Decimal("50.00")


def _q(x):
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def _fmt(x):
    return f"{_q(x):.2f}"


def _unit_price(sku, catalog):
    # rule o1: any sku starting with GIFT- is free
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def price(lines, catalog):
    """Price filled quantities.

    lines: list of dict with keys sku:str, filled:int (other keys are kept)
    catalog: {sku: {"price": "12.50", ...}}
    returns dict(lines=[line + unit:str total:str], subtotal:str, tax:str,
                 shipping:str, total:str); money as 2-decimal strings.
    """
    priced = []
    subtotal = Decimal("0")
    for line in lines:
        unit = _unit_price(line["sku"], catalog)
        filled = int(line["filled"])
        total = Decimal(filled) * unit
        if filled >= BULK_THRESHOLD:
            total *= BULK_FACTOR
        total = _q(total)
        subtotal += total
        out = dict(line)
        out["unit"] = _fmt(unit)
        out["total"] = _fmt(total)
        priced.append(out)

    subtotal = _q(subtotal)
    tax = _q(subtotal * TAX_RATE)
    shipping = SHIPPING_FEE if Decimal("0") < subtotal < SHIPPING_LIMIT else Decimal("0.00")
    shipping = _q(shipping)
    total = _q(subtotal + tax + shipping)
    return {
        "lines": priced,
        "subtotal": _fmt(subtotal),
        "tax": _fmt(tax),
        "shipping": _fmt(shipping),
        "total": _fmt(total),
    }
