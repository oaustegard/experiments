from datetime import date, timedelta

def count_weekdays(start: str, end: str) -> int:
    s = date.fromisoformat(start)
    e = date.fromisoformat(end)
    return sum(1 for i in range((e - s).days) if (s + timedelta(days=i)).weekday() < 5)
