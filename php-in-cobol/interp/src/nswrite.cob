>>SOURCE FORMAT IS FREE
*> ns_write_chk USING node line: a nullsafe property ($a?->b) cannot be the
*> target of a write, so PHP stops at compile time. Walks down the object and
*> index chain of the target (($a?->b)->c, ($a?->b)[0]) looking for one.
IDENTIFICATION DIVISION.
PROGRAM-ID. ns_write_chk.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 it BINARY-LONG.
LINKAGE SECTION.
01 in-node BINARY-LONG.
01 in-line BINARY-LONG.
PROCEDURE DIVISION USING in-node in-line.
    MOVE in-node TO it
    PERFORM UNTIL it = 0
        IF n-kind(it) = N-PROP AND n-ns(it) = 1
            MOVE in-line TO g-line
            CALL "rt_fatal_msg" USING "Can't use nullsafe operator in write context\"
            GOBACK
        END-IF
        IF n-kind(it) = N-PROP OR n-kind(it) = N-DIM
            MOVE n-a(it) TO it
        ELSE
            MOVE 0 TO it
        END-IF
    END-PERFORM
    GOBACK.
