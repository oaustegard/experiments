>>SOURCE FORMAT IS FREE
*> array_diff_key(array, array, ...): entries of the first array whose key
*> is not present in any other array (key compared by ===, values ignored).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_diff_key.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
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
01 scanned BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n 255 ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    MOVE 0 TO scanned
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kc
            MOVE 0 TO found
            PERFORM VARYING j FROM 2 BY 1 UNTIL j > BI-ARGC OR found = 1
                CALL "bi_array_arg" USING BI-CALL j oh ok
                IF ok NOT = 0
                    CALL "arr_find" USING oh kc oslot
                    IF oslot NOT = 0
                        MOVE 1 TO found
                    END-IF
                END-IF
            END-PERFORM
            IF found = 0
                CALL "arr_elem_val" USING slot h v scanned
                CALL "arr_share" USING v
                CALL "arr_set" USING h2 kc v
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_diff_key.
