# top_words

`top_words(text: str, n: int) -> list[tuple[str, int]]`

Find the `n` most frequent words in `text`. A word is a maximal run of ASCII letters (`a-z`, `A-Z`);
everything else is a separator. Words are compared in lowercase and returned in lowercase.

Return a list of `(word, count)` tuples, most frequent first. If there are fewer than `n` distinct words,
return all of them. `n` is at least 1.

Examples:

```
top_words("the cat the dog the cat", 2)  == [("the", 3), ("cat", 2)]
top_words("Go go GO stop", 1)            == [("go", 3)]
top_words("", 3)                         == []
```
