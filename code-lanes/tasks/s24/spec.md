# RingBuffer

Write a class `RingBuffer(capacity)`: a fixed-size buffer that overwrites its oldest item when full.

- `capacity` must be an int >= 1, otherwise `ValueError` (bools count as invalid).
- `push(item)`: appends the item. If the buffer already holds `capacity` items, the oldest is dropped first and returned by `push`; otherwise `push` returns `None`. (Note an item may itself be `None`; a dropped `None` is still returned as `None`.)
- `pop()`: removes and returns the OLDEST item. On an empty buffer raise `IndexError`.
- `peek_newest()`: returns the newest item without removing it. Empty buffer raises `IndexError`.
- `to_list()`: items from oldest to newest, as a new list.
- `len(buf)` is the current item count; `buf.is_full()` is True when `len(buf) == capacity`.
- `buf[i]` gives the i-th oldest item (`buf[0]` oldest); negative indexes count from the newest (`buf[-1]` newest); out-of-range raises `IndexError`.

Example:
```
b = RingBuffer(3)
for x in [1, 2, 3, 4]: r = b.push(x)    # last push returns 1
b.to_list()      # [2, 3, 4]
b.pop()          # 2
b[-1]            # 4
b.push(5); b.push(6)   # second push drops 3
b.to_list()      # [4, 5, 6]
```
