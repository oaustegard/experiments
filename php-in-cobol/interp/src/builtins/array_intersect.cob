>>SOURCE FORMAT IS FREE
*> array_intersect(array, array, ...): the entries of the first array whose string
*> value is present in every other array. Keys of the first array are kept.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_intersect.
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
01 oh      BINARY-LONG.
01 out-h   BINARY-LONG.
01 i       BINARY-LONG.
01 j       BINARY-LONG.
01 k       BINARY-LONG.
01 slot    BINARY-LONG.
01 oslot   BINARY-LONG.
01 found   BINARY-LONG.
01 missing BINARY-LONG.
01 eqf     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n big-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h1 ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING out-h
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h1)
        COMPUTE slot = a-base(h1) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            CALL "val_str" USING v sv
            MOVE 0 TO missing
            PERFORM VARYING j FROM 2 BY 1 UNTIL j > BI-ARGC OR missing = 1
                CALL "bi_array_arg" USING BI-CALL j oh ok
                IF ok = 0 GOBACK END-IF
                MOVE 0 TO found
                PERFORM VARYING k FROM 0 BY 1 UNTIL k >= a-used(oh) OR found = 1
                    COMPUTE oslot = a-base(oh) + k
                    IF e-kt(oslot) NOT = 0
                        CALL "val_deref" USING e-val(oslot) ov
                        CALL "val_str" USING ov os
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
                IF found = 0 MOVE 1 TO missing END-IF
            END-PERFORM
            IF missing = 0
                CALL "arr_share" USING v
                CALL "arr_key" USING slot kv
                CALL "arr_set" USING out-h kv v
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE out-h TO R-H
    GOBACK.
END PROGRAM bi_array_intersect.
