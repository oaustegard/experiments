# Trie

Write a class `Trie` (no constructor arguments) storing a set of lowercase-or-any strings.

- `insert(word)`: adds `word`. Inserting a word already present has no effect. The empty string is a valid word.
- `contains(word)`: True if exactly this word was inserted (a prefix of an inserted word is not enough).
- `count_prefix(prefix)`: number of DISTINCT inserted words that start with `prefix` (a word is a prefix of itself). The empty prefix counts all words.
- `remove(word)`: removes `word` and returns True, or returns False if it was not present.
- `len(trie)`: number of distinct words.
- `words_with_prefix(prefix)`: list of the matching distinct words in alphabetical (code point) order.

Matching is case-sensitive. Non-string arguments raise `TypeError`.

Example:
```
t = Trie()
for w in ["car", "card", "care", "cat", "car"]: t.insert(w)
len(t)                       # 4
t.count_prefix("car")        # 3
t.words_with_prefix("ca")    # ["car", "card", "care", "cat"]
t.contains("ca")             # False
t.remove("car"); t.count_prefix("car")   # 2
```
