import heapq


class MinHeap:
    def __init__(self):
        self._prio = {}
        self._heap = []

    def push(self, key, priority):
        if key in self._prio:
            raise KeyError(key)
        self._prio[key] = priority
        heapq.heappush(self._heap, (priority, key))

    def _clean(self):
        while self._heap:
            p, k = self._heap[0]
            if k in self._prio and self._prio[k] == p:
                return
            heapq.heappop(self._heap)

    def peek_min(self):
        self._clean()
        if not self._heap:
            raise IndexError("empty")
        p, k = self._heap[0]
        return (k, p)

    def pop_min(self):
        self._clean()
        if not self._heap:
            raise IndexError("empty")
        p, k = heapq.heappop(self._heap)
        del self._prio[k]
        return (k, p)

    def decrease_key(self, key, new_priority):
        if key not in self._prio:
            raise KeyError(key)
        cur = self._prio[key]
        if new_priority > cur:
            raise ValueError("priority increase")
        if new_priority == cur:
            return
        self._prio[key] = new_priority
        heapq.heappush(self._heap, (new_priority, key))

    def priority(self, key):
        return self._prio[key]

    def __contains__(self, key):
        return key in self._prio

    def __len__(self):
        return len(self._prio)
