from datetime import date, timedelta

def count_weekdays(start: str, end: str) -> int:
    d = date.fromisoformat(start)
    e = date.fromisoformat(end)
    n = 0
    while d <= e:
        if d.weekday() < 5:
            n += 1
        d += timedelta(days=1)
    return n
