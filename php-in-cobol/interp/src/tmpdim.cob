>>SOURCE FORMAT IS FREE
*> tmp_dim_chk USING node flag: flag is 1 when an index chain ($x[..][..])
*> is rooted at a value that is not a variable (a call, a constant, a literal),
*> so PHP cannot write through it and a by-reference argument is an error.
IDENTIFICATION DIVISION.
PROGRAM-ID. tmp_dim_chk.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 it BINARY-LONG.
LINKAGE SECTION.
01 in-node BINARY-LONG.
01 out-flag BINARY-LONG.
PROCEDURE DIVISION USING in-node out-flag.
    MOVE 0 TO out-flag
    MOVE in-node TO it
    PERFORM UNTIL it = 0
        IF n-kind(it) = N-DIM
            MOVE n-a(it) TO it
        ELSE
            IF n-kind(it) = N-VAR OR n-kind(it) = N-VARVAR
                    OR n-kind(it) = N-PROP OR n-kind(it) = N-SPROP
                MOVE 0 TO it
            ELSE
                MOVE 1 TO out-flag
                MOVE 0 TO it
            END-IF
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM tmp_dim_chk.
