*> A compiled regular expression (subset) shared by bi_preg_match and pr_match.
*> Each atom is a set of byte codes (PR-SET, index = ORD(char), '1' = member)
*> repeated PR-MIN..PR-MAX times (PR-MAX -1 = no limit), or an anchor:
*> PR-TYPE 1 = set, 2 = start (^), 3 = end ($).
01 PR-STATE EXTERNAL.
   05 PR-NATOMS   BINARY-LONG.
   05 PR-ICASE    BINARY-LONG.
   05 PR-SUBJ-H   BINARY-LONG.
   05 PR-SUBJ-LEN BINARY-LONG.
   05 PR-ATOM OCCURS 256.
      10 PR-TYPE  BINARY-LONG.
      10 PR-MIN   BINARY-LONG.
      10 PR-MAX   BINARY-LONG.
      10 PR-SET   PIC X(256).
