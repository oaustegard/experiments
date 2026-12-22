"""Write what the model agents see: one directory per document with the text, the vocabulary and the instructions.

    python3 make.py OUTDIR
"""
import sys
from pathlib import Path

import gold
import rules

COMMON = """You turn a policy document into rules for a logic solver. Read doc.md and vocab.txt in this directory.
Sentences are numbered [S1], [S2], ... One rule per line:

S<sentence> ; force ; action ; when ; unless

- action is a name from vocab.txt. when and unless are expressions over situation names from vocab.txt using & (and),
  | (or), ~ (not) and parentheses. Write T for "always" in when, and - for "no exception" in unless.
- A default stated with 'should', 'usually' or 'generally' is still a must.
- A sentence may give several rules, or none (description, or nothing that obliges or permits).
- When another sentence says outright that it limits an earlier or later rule ("however", "except", "this does not
  apply", "apart from", "otherwise", "that permission is withdrawn"), write the limit into the limited rule's when or
  unless. When two sentences merely clash without saying so, write both as they stand.

Also list any relation between two actions that a clash would depend on, one per line:

L ; action_a ; action_b ; S<sentence>      doing a counts as doing b
L ; action_a ; ~action_b ; S<sentence>     doing a rules out doing b

Put the sentence that states the relation in the last field, or the word assumed if no sentence states it.
"""

# The second experiment's wording: it quotes no phrase from any test document.
COMMON_HARD = COMMON.replace("""- When another sentence says outright that it limits an earlier or later rule ("however", "except", "this does not
  apply", "apart from", "otherwise", "that permission is withdrawn"), write the limit into the limited rule's when or
  unless. When two sentences merely clash without saying so, write both as they stand.
""", """- When one sentence says outright that it limits, suspends or widens rules stated elsewhere, write that into the when
  or unless of every rule it affects. If that sentence also forbids or requires something in its own words, give that
  rule too. When two sentences merely clash without saying so, write both as they stand.
- unless is a further condition that switches the rule off. Never repeat the rule's own when there.
- A defined term stands for the situations in its definition.
""")

WIDE = """
force is one of:
  must      the action is required
  not       the action is forbidden
  may       the action is permitted
  neednot   it is permitted NOT to do the action (excused, free to leave it undone)
  factor    something to weigh, which neither requires nor forbids (the solver ignores these)
  skip      the sentence states a rule that this format cannot express
"""

NARROW = """
force is one of:
  must      the action is required
  not       the action is forbidden
  may       the action is permitted
Every rule must be written with one of these three.
"""


def document(doc):
    out, n = [f"# {doc.title}", ""], 0
    for item in doc.body:
        if isinstance(item, str):
            out += ["", item, ""]
        else:
            n += 1
            out.append(f"[S{n}] {item[1]}")
    return "\n".join(out) + "\n"


def vocabulary(doc):
    return ("Situations (true or false; independent of each other)\n"
            + "".join(f"  {k}: {v}\n" for k, v in doc.situations.items())
            + "\nActions\n" + "".join(f"  {k}: {v}\n" for k, v in doc.actions.items()))


def main(out):
    for key in gold.DOCS:
        doc = rules.Doc(key)
        d = Path(out) / key
        d.mkdir(parents=True, exist_ok=True)
        (d / "doc.md").write_text(document(doc))
        (d / "vocab.txt").write_text(vocabulary(doc))
        (d / "instructions_wide.txt").write_text(COMMON + WIDE)
        (d / "instructions_narrow.txt").write_text(COMMON + NARROW)
        print(key, len(doc.sentences), "sentences,", len(doc.gold_rules), "gold rules,",
              len(rules.clashes(doc, doc.gold_rules, doc.gold_links)), "gold clashes,",
              "gold self-score", rules.score(doc, doc.gold_rules, [(a, b, "S1") for a, b in doc.gold_links]))


if __name__ == "__main__":
    main(sys.argv[1])
