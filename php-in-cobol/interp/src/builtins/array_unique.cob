>>SOURCE FORMAT IS FREE
*> array_unique(array, flags = SORT_STRING): removes duplicate values, keeping the
*> first occurrence and its key. Values are compared as strings (the default flag).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_unique.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==tt==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 seen  BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 st    BINARY-LONG.
01 s     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    CALL "arr_alloc" USING seen
    MOVE T-TRUE TO tt-t
    MOVE 0 TO tt-h
    MOVE 0 TO tt-i
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            CALL "val_str" USING v sv
            CALL "arr_norm_key" USING sv nk st
            IF st = 0
                CALL "arr_find" USING seen nk s
                IF s = 0
                    CALL "arr_set" USING seen nk tt
                    MOVE e-val(slot) TO v
                    CALL "arr_share" USING v
                    CALL "arr_key" USING slot kv
                    CALL "arr_set" USING h2 kv v
                END-IF
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_unique.
