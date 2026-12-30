from decimal import Decimal, ROUND_HALF_UP

CENT = Decimal("0.01")
BULK_THRESHOLD = 10
BULK_FACTOR = Decimal("0.80")
TAX_RATE = Decimal("0.0825")
SHIPPING_FEE = Decimal("5.00")
FREE_SHIPPING_FROM = Decimal("50.00")


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _unit_price(sku: str, catalog: dict) -> Decimal:
    # Any sku starting with GIFT- is free.
    if sku.startswith("GIFT-"):
        return Decimal("0.00")
    if sku not in catalog:
        # Unknown skus only reach pricing with filled=0 (carol's reason lines).
        return Decimal("0.00")
    return Decimal(catalog[sku]["price"])


def _line_total(sku: str, filled: int, catalog: dict) -> Decimal:
    total = _unit_price(sku, catalog) * filled
    if filled >= BULK_THRESHOLD:
        total = total * BULK_FACTOR
    return _cents(total)


def price(alloc: list, catalog: dict) -> list:
    """Price allocated lines; pricing uses the FILLED quantity."""
    priced = []
    for line in alloc:
        sku = line["sku"]
        filled = line["filled"]
        unit = _cents(_unit_price(sku, catalog))
        priced.append({
            "order": line["order"],
            "sku": sku,
            "name": catalog.get(sku, {}).get("name", ""),
            "qty": line["qty"],
            "filled": filled,
            "backorder": line["backorder"],
            "unit": f"{unit:.2f}",
            "total": f"{_line_total(sku, filled, catalog):.2f}",
        })
    return priced


def order_totals(priced: list) -> dict:
    """Per-order subtotal, tax, shipping and total as 2-decimal strings."""
    subtotals: dict = {}
    order_names: list = []
    for line in priced:
        order = line["order"]
        if order not in subtotals:
            subtotals[order] = Decimal("0.00")
            order_names.append(order)
        subtotals[order] += Decimal(line["total"])

    totals = {}
    for order in order_names:
        subtotal = _cents(subtotals[order])
        tax = _cents(subtotal * TAX_RATE)
        shipping = SHIPPING_FEE if Decimal("0") < subtotal < FREE_SHIPPING_FROM else Decimal("0.00")
        shipping = _cents(shipping)
        total = _cents(subtotal + tax + shipping)
        totals[order] = {
            "subtotal": f"{subtotal:.2f}",
            "tax": f"{tax:.2f}",
            "shipping": f"{shipping:.2f}",
            "total": f"{total:.2f}",
        }
    return totals
