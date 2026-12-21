>>SOURCE FORMAT IS FREE
*> array_diff_assoc(array, array, ...): entries of the first array whose key
*> and string value are both present in every other array (key by ===,
*> value by (string) comparison).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_diff_assoc.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ov==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sa==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sb==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 oh    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 slot  BINARY-LONG.
01 oslot BINARY-LONG.
01 found BINARY-LONG.
01 eqflag  BINARY-LONG.
01 msg   PIC X(160).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n 255 ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kc
            CALL "val_deref" USING e-val(slot) v
            MOVE 0 TO found
            PERFORM VARYING j FROM 2 BY 1 UNTIL j > BI-ARGC OR found = 1
                CALL "bi_array_arg" USING BI-CALL j oh ok
                IF ok NOT = 0
                    CALL "arr_find" USING oh kc oslot
                    IF oslot NOT = 0
                        CALL "val_deref" USING e-val(oslot) ov
                        CALL "val_str" USING v sa
                        CALL "val_str" USING ov sb
                        MOVE 0 TO eqflag
                        IF sa-i = sb-i
                            IF sa-i = 0
                                MOVE 1 TO eqflag
                            ELSE
                                IF g-heap(sa-h:sa-i) = g-heap(sb-h:sb-i)
                                    MOVE 1 TO eqflag
                                END-IF
                            END-IF
                        END-IF
                        IF eqflag = 1
                            MOVE 1 TO found
                        END-IF
                    END-IF
                END-IF
            END-PERFORM
            IF found = 0
                MOVE e-val(slot) TO v
                CALL "arr_share" USING v
                CALL "arr_set" USING h2 kc v
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_diff_assoc.
