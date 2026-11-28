from decimal import Decimal

def format_money(amount: str) -> str:
    q = Decimal(amount).quantize(Decimal("0.01"))
    return f"${q:,.2f}"
