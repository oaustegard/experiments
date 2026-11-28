def _num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


class TokenBucket:
    def __init__(self, capacity, rate):
        if not _num(capacity) or not _num(rate) or not capacity > 0 or not rate >= 0:
            raise ValueError("bad parameters")
        self.capacity = capacity
        self.rate = rate
        self._tokens = capacity
        self._last = None

    def _at(self, t):
        if not _num(t):
            raise ValueError("bad time")
        if self._last is None:
            return self._tokens
        if t < self._last:
            raise ValueError("time went backwards")
        return min(self.capacity, self._tokens + (t - self._last) * self.rate)

    def allow(self, t, cost=1):
        if not _num(cost) or not cost > 0:
            raise ValueError("bad cost")
        tokens = self._at(t)
        self._tokens = tokens
        self._last = t
        if cost > self.capacity or tokens < cost:
            return False
        self._tokens = tokens - cost
        return True

    def available(self, t):
        return self._at(t)
