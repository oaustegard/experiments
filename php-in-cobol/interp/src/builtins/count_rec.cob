>>SOURCE FORMAT IS FREE
*> bi_count_rec(h total): adds to total the number of live elements of array h,
*> counting nested arrays' elements too (count($a, COUNT_RECURSIVE)).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_count_rec IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 i    BINARY-LONG.
01 slot BINARY-LONG.
01 sub  BINARY-LONG.
LINKAGE SECTION.
01 p-h     BINARY-LONG.
01 p-total BINARY-LONG.
PROCEDURE DIVISION USING p-h p-total.
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(p-h)
        COMPUTE slot = a-base(p-h) + i
        IF e-kt(slot) NOT = 0
            ADD 1 TO p-total
            IF e-t(slot) = T-ARRAY
                MOVE e-h(slot) TO sub
                CALL "bi_count_rec" USING sub p-total
            END-IF
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM bi_count_rec.
