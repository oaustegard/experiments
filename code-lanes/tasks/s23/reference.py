class Trie:
    def __init__(self):
        self._root = {"c": {}, "end": False, "n": 0}
        self._size = 0

    @staticmethod
    def _chk(s):
        if not isinstance(s, str):
            raise TypeError("string required")

    def _find(self, s):
        node = self._root
        for ch in s:
            node = node["c"].get(ch)
            if node is None:
                return None
        return node

    def insert(self, word):
        self._chk(word)
        n = self._find(word)
        if n is not None and n["end"]:
            return
        node = self._root
        node["n"] += 1
        for ch in word:
            node = node["c"].setdefault(ch, {"c": {}, "end": False, "n": 0})
            node["n"] += 1
        node["end"] = True
        self._size += 1

    def contains(self, word):
        self._chk(word)
        n = self._find(word)
        return n is not None and n["end"]

    def count_prefix(self, prefix):
        self._chk(prefix)
        n = self._find(prefix)
        return 0 if n is None else n["n"]

    def remove(self, word):
        self._chk(word)
        if not self.contains(word):
            return False
        node = self._root
        node["n"] -= 1
        for ch in word:
            nxt = node["c"][ch]
            nxt["n"] -= 1
            if nxt["n"] == 0:
                del node["c"][ch]
                self._size -= 1
                return True
            node = nxt
        node["end"] = False
        self._size -= 1
        return True

    def __len__(self):
        return self._size

    def words_with_prefix(self, prefix):
        self._chk(prefix)
        node = self._find(prefix)
        out = []
        if node is None:
            return out

        def walk(nd, acc):
            if nd["end"]:
                out.append(acc)
            for ch in sorted(nd["c"]):
                walk(nd["c"][ch], acc + ch)
        walk(node, prefix)
        return out
