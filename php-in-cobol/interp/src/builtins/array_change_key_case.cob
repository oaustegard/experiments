>>SOURCE FORMAT IS FREE
*> array_change_key_case(array [, mode]): string keys are lowercased
*> (CASE_LOWER, the default) or uppercased (CASE_UPPER = 1). Integer keys
*> and values are kept as they are; keys are re-normalized after the change.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_change_key_case.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ck==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 slot  BINARY-LONG.
01 st    BINARY-LONG.
01 upm    BINARY-LONG VALUE 0.
01 mode-v BINARY-DOUBLE SIGNED.
01 o     BINARY-LONG.
01 chr    PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO upm
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n mode-v
        IF mode-v = 1 MOVE 1 TO upm END-IF
    END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR g-halt NOT = 0
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kv
            IF kv-t = T-STRING
                PERFORM CONVERT-KEY
                CALL "arr_norm_key" USING ck nk st
            ELSE
                MOVE kv TO nk
            END-IF
            CALL "val_deref" USING e-val(slot) res
            CALL "arr_share" USING res
            CALL "arr_set" USING h2 nk res
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.

*> copies the string key kv to a new heap string in ck, case-changed
CONVERT-KEY.
    MOVE g-htop TO o
    PERFORM VARYING j FROM 0 BY 1 UNTIL j >= kv-i
        MOVE g-heap(kv-h + j : 1) TO chr
        IF upm = 1
            MOVE FUNCTION UPPER-CASE(chr) TO chr
        ELSE
            MOVE FUNCTION LOWER-CASE(chr) TO chr
        END-IF
        MOVE chr TO g-heap(g-htop + j : 1)
    END-PERFORM
    ADD kv-i TO g-htop
    MOVE T-STRING TO ck-t
    MOVE o TO ck-h
    MOVE kv-i TO ck-i.
END PROGRAM bi_array_change_key_case.
