>>SOURCE FORMAT IS FREE
*> array_reverse(array, preserve_keys = false)
*> Returns the entries in reverse order. String keys are always kept; integer
*> keys are renumbered unless preserve_keys is true.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_reverse.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==pc==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 h       BINARY-LONG.
01 h2      BINARY-LONG.
01 i       BINARY-LONG.
01 slot    BINARY-LONG.
01 st      BINARY-LONG.
01 flag    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO flag
    CALL "bi_arg" USING BI-CALL two-n pc
    IF pc-t NOT = T-NULL
        CALL "val_bool" USING pc flag
    END-IF

    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM a-used(h) BY -1 UNTIL i < 1
        COMPUTE slot = a-base(h) + i - 1
        IF e-kt(slot) NOT = 0
            MOVE e-val(slot) TO v
            CALL "arr_share" USING v
            IF e-kt(slot) = 1 AND flag = 0
                CALL "arr_append" USING h2 v st
            ELSE
                CALL "arr_key" USING slot kv
                CALL "arr_set" USING h2 kv v
            END-IF
        END-IF
    END-PERFORM

    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_reverse.
