>>SOURCE FORMAT IS FREE
*> array_is_list(array): true when the keys are 0, 1, ... in order
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_is_list.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
01 one-n  BINARY-LONG VALUE 1.
01 ok     BINARY-LONG.
01 h      BINARY-LONG.
01 i      BINARY-LONG.
01 slot   BINARY-LONG.
01 want   BINARY-LONG.
01 flag   BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    MOVE 1 TO flag
    MOVE 0 TO want
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR flag = 0
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kv
            IF kv-t NOT = T-INT OR kv-i NOT = want
                MOVE 0 TO flag
            END-IF
            ADD 1 TO want
        END-IF
    END-PERFORM
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_array_is_list.
