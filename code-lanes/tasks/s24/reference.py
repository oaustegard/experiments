class RingBuffer:
    def __init__(self, capacity):
        if isinstance(capacity, bool) or not isinstance(capacity, int) or capacity < 1:
            raise ValueError("bad capacity")
        self.capacity = capacity
        self._buf = [None] * capacity
        self._start = 0
        self._n = 0

    def push(self, item):
        dropped = None
        if self._n == self.capacity:
            dropped = self._buf[self._start]
            self._buf[self._start] = item
            self._start = (self._start + 1) % self.capacity
        else:
            self._buf[(self._start + self._n) % self.capacity] = item
            self._n += 1
        return dropped

    def pop(self):
        if self._n == 0:
            raise IndexError("empty")
        v = self._buf[self._start]
        self._buf[self._start] = None
        self._start = (self._start + 1) % self.capacity
        self._n -= 1
        return v

    def peek_newest(self):
        if self._n == 0:
            raise IndexError("empty")
        return self._buf[(self._start + self._n - 1) % self.capacity]

    def to_list(self):
        return [self._buf[(self._start + i) % self.capacity] for i in range(self._n)]

    def __len__(self):
        return self._n

    def is_full(self):
        return self._n == self.capacity

    def __getitem__(self, i):
        if not isinstance(i, int):
            raise TypeError("index must be int")
        if i < 0:
            i += self._n
        if i < 0 or i >= self._n:
            raise IndexError("out of range")
        return self._buf[(self._start + i) % self.capacity]
