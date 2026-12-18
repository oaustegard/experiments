# Query-writing prompt

Each Claude Haiku subagent received this prompt with a file of 80 sampled notes (`{id, text}`, text cut at 1,500
characters) and wrote `{id, free, reworded}` per note. The note files and the queries stay in `data/` (private).

> Read `<sample file>`: a JSON list of 80 items {id, text}, each a note from an AI assistant's long-term memory store.
> For each note, write two search queries that the assistant might later type into its memory search when it needs
> that note, without having the note in front of it:
>
> - "free": 3-8 words, written naturally as someone recalling the topic would phrase it. Shared words with the note
>   are fine, but do not copy a distinctive phrase, id, hash or number verbatim.
> - "reworded": 3-8 words asking for the same note but using NO content word from the note (no noun, verb,
>   adjective, name or identifier that appears in the text, in any inflection). Use synonyms, the general concept, or
>   the purpose. Stopwords are fine.
>
> Each query must identify that note's specific subject, not a generic theme. Do not read any other file.
>
> Write the result to `<queries file>` as a JSON list of {"id", "free", "reworded"} in the same order, all 80 items.
