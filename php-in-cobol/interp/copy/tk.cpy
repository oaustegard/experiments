*> Parser cursor state. Copy into LOCAL-STORAGE (each recursion level has
*> its own); pair with COPY "tkp.cpy" in the PROCEDURE DIVISION.
01 cur-type  BINARY-LONG.
01 cur-text  PIC X(40).
01 cur-off   BINARY-LONG.
01 cur-len   BINARY-LONG.
01 cur-line  BINARY-LONG.
01 new-idx   BINARY-LONG.
01 new-kind  BINARY-LONG.
01 want      PIC X(8).
