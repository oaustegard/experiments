>>SOURCE FORMAT IS FREE
*> array_key_first(array): first key, or null when the array is empty.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_key_first.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 i     BINARY-LONG.
01 h     BINARY-LONG.
01 slot  BINARY-LONG.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot BI-RESULT
            GOBACK
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM bi_array_key_first.
