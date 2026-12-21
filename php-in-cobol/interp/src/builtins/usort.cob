>>SOURCE FORMAT IS FREE
*> usort(array &$array, callable $cmp): sorts the values with the callback and
*> renumbers the keys from 0. The sort itself is array_usort (uasort.cob), which
*> keeps the keys; this program then rebuilds the array with keys 0..n-1.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_usort.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 val-mode BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 p     USAGE POINTER.
COPY "cell.cpy" REPLACING ==:X:== BY ==av==.
LINKAGE SECTION.
COPY "bicall.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "array_usort" USING BI-CALL val-mode
    IF R-T NOT = T-TRUE GOBACK END-IF
    *> renumber: copy the live entries, in their sorted order, into a new array
    CALL "bi_ref_array" USING BI-CALL one-n p ok
    IF ok = 0 GOBACK END-IF
    SET ADDRESS OF arr TO p
    MOVE arr-h TO h
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            MOVE e-val(slot) TO av
            CALL "arr_share" USING av
            CALL "arr_append" USING h2 av st
        END-IF
    END-PERFORM
    MOVE h2 TO arr-h
    GOBACK.
END PROGRAM bi_usort.
