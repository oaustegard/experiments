>>SOURCE FORMAT IS FREE
*> array_diff(array, array, ...): the entries of the first array whose string
*> value is not present in any of the other arrays. Keys are kept.
*> Each value is converted to a string once: the other arrays are converted
*> up front into string arrays sh(j), so "Array to string conversion" warnings
*> come once per element, as in PHP.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_diff.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ov==.
COPY "cell.cpy" REPLACING ==:X:== BY ==os==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
01 one-n   BINARY-LONG VALUE 1.
01 big-n   BINARY-LONG VALUE 99.
01 ok      BINARY-LONG.
01 h1      BINARY-LONG.
01 h2      BINARY-LONG.
01 oh      BINARY-LONG.
01 out-h   BINARY-LONG.
01 sh-tab.
   05 sh   BINARY-LONG OCCURS 100 TIMES.
01 st      BINARY-LONG.
01 i       BINARY-LONG.
01 j       BINARY-LONG.
01 k       BINARY-LONG.
01 slot    BINARY-LONG.
01 oslot   BINARY-LONG.
01 found   BINARY-LONG.
01 eqf    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n big-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h1 ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING out-h
    *> convert the other arrays' values to strings, once each
    PERFORM VARYING j FROM 2 BY 1 UNTIL j > BI-ARGC
        CALL "bi_array_arg" USING BI-CALL j oh ok
        IF ok = 0 GOBACK END-IF
        CALL "arr_alloc" USING sh(j)
        PERFORM VARYING k FROM 0 BY 1 UNTIL k >= a-used(oh)
            COMPUTE oslot = a-base(oh) + k
            IF e-kt(oslot) NOT = 0
                CALL "val_deref" USING e-val(oslot) ov
                CALL "val_str" USING ov os
                CALL "arr_append" USING sh(j) os st
            END-IF
        END-PERFORM
    END-PERFORM
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h1)
        COMPUTE slot = a-base(h1) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            CALL "val_str" USING v sv
            MOVE 0 TO found
            PERFORM VARYING j FROM 2 BY 1 UNTIL j > BI-ARGC OR found = 1
                PERFORM VARYING k FROM 0 BY 1 UNTIL k >= a-used(sh(j)) OR found = 1
                    COMPUTE oslot = a-base(sh(j)) + k
                    IF e-kt(oslot) NOT = 0
                        MOVE e-val(oslot) TO os
                        MOVE 0 TO eqf
                        IF sv-i = os-i
                            IF sv-i = 0
                                MOVE 1 TO eqf
                            ELSE
                                IF g-heap(sv-h:sv-i) = g-heap(os-h:os-i)
                                    MOVE 1 TO eqf
                                END-IF
                            END-IF
                        END-IF
                        IF eqf = 1 MOVE 1 TO found END-IF
                    END-IF
                END-PERFORM
            END-PERFORM
            IF found = 0
                CALL "arr_share" USING v
                CALL "arr_key" USING slot kv
                CALL "arr_set" USING out-h kv v
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE out-h TO R-H
    GOBACK.
END PROGRAM bi_array_diff.
