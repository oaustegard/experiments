def moving_average(values, window):
    if isinstance(window, bool) or not isinstance(window, int) or window < 1:
        raise ValueError("bad window")
    out = []
    for i in range(len(values)):
        chunk = [v for v in values[max(0, i - window + 1): i + 1] if v is not None]
        out.append(sum(chunk) / len(chunk) if chunk else None)
    return out
