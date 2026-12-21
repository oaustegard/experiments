>>SOURCE FORMAT IS FREE
*> array_search(needle, haystack, strict = false): the key of the first
*> element equal to needle, or false when there is none.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_search.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==needle==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 i       BINARY-LONG.
01 h       BINARY-LONG.
01 slot    BINARY-LONG.
01 ok      BINARY-LONG.
01 strict-f BINARY-LONG.
01 flag    BINARY-LONG.
01 found   BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n needle
    CALL "bi_array_arg" USING BI-CALL two-n h ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO strict-f
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n sv
        CALL "val_bool" USING sv strict-f
    END-IF
    MOVE 0 TO found
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR found = 1
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            IF strict-f = 1
                CALL "val_ident" USING needle v flag
            ELSE
                CALL "val_eq" USING needle v flag
            END-IF
            IF flag = 1
                MOVE 1 TO found
                CALL "arr_key" USING slot kv
            END-IF
        END-IF
    END-PERFORM
    IF found = 1
        MOVE kv-t TO R-T
        MOVE kv-h TO R-H
        MOVE kv-i TO R-I
    ELSE
        MOVE T-FALSE TO R-T
    END-IF
    GOBACK.
END PROGRAM bi_array_search.
