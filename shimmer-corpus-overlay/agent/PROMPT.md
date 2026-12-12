Below is a list of terms taken from a collection of documents. Each line is a term, a tab, and one sentence it appears in.

For every term that names a specific thing which also goes by other names, write one JSON line:
{"term": "<the term exactly as given>", "aliases": ["<other name>", ...]}

Aliases are other ways people write the same thing in documents or in a search box: the full name of an abbreviation, the abbreviation or official symbol of a full name, an older or alternative name, a spelling variant. Give up to six, most common first.

Rules:
- Only exact synonyms. Leave out broader terms, narrower terms, family members and things that are merely related (IL-8 is not an alias of IL-6).
- Use the sentence to decide which meaning of an ambiguous term is meant.
- Skip ordinary words, verb forms, plurals and terms with no other name. Most terms may need no line.
- Do not list variants that differ only in capitals, hyphens or spaces.
- Output JSON lines only.

Terms:
