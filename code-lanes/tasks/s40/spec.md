# TokenBucket

Write a class `TokenBucket(capacity, rate)`: a rate limiter driven by explicit timestamps (seconds, numbers), never the real clock.

- `capacity` is a number > 0 and `rate` a number >= 0 (tokens added per second); bools or other types, or out-of-range values, raise `ValueError`.
- The bucket starts full. Tokens accrue continuously at `rate` per second, capped at `capacity`.
- `allow(t, cost=1)`: first brings the bucket up to time `t`. If at least `cost` tokens are available, it removes them and returns `True`; otherwise it returns `False` and removes nothing (the accrued tokens stay). `cost` must be a number > 0 else `ValueError`; a `t` that is not a number (or is a bool) raises `ValueError` from either method; a `cost` above `capacity` always returns `False`.
- `available(t)`: tokens that would be available at time `t`, without changing anything.
- Timestamps must never go backwards: if `t` is earlier than the latest `t` given to a previous `allow`, raise `ValueError` (from either method) and change nothing. Equal timestamps are fine. The first call may use any `t`.

Example (capacity 2, rate 1):
```
b = TokenBucket(2, 1)
b.allow(0), b.allow(0), b.allow(0)   # True, True, False
b.available(0.5)                     # 0.5
b.allow(1)                           # True
b.allow(1)                           # False
```
