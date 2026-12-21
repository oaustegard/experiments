>>SOURCE FORMAT IS FREE
*> array_fill_keys(keys, value): an array with each key (from the values of
*> keys) set to value. An int or numeric string key is normalised as usual;
*> any other key is converted to a string first, as PHP does.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_fill_keys.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==fv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==argv==.
01 two-n BINARY-LONG VALUE 2.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 st    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL two-n argv
    CALL "val_deref" USING argv fv
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            IF v-t = T-INT OR v-t = T-STRING
                CALL "arr_norm_key" USING v nk st
            ELSE
                CALL "val_str" USING v sv
                CALL "arr_norm_key" USING sv nk st
            END-IF
            CALL "arr_share" USING fv
            CALL "arr_set" USING h2 nk fv
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_fill_keys.
