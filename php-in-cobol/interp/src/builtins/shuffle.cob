>>SOURCE FORMAT IS FREE
*> shuffle(array &$array): puts the values in random order, keys renumbered
*> from 0. Returns true. Fisher-Yates over the slot numbers of the live entries.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_shuffle.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==av==.
01 one-n BINARY-LONG VALUE 1.
01 tru   BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 m     BINARY-LONG.
01 s     BINARY-LONG.
01 t     BINARY-LONG.
01 st    BINARY-LONG.
01 seeded BINARY-LONG VALUE 0.
01 rnd   PIC 9V9(9).
01 p     USAGE POINTER.
01 ix    BINARY-LONG OCCURS 1000000 TIMES.
LINKAGE SECTION.
COPY "bicall.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_ref_array" USING BI-CALL one-n p ok
    IF ok = 0 GOBACK END-IF
    SET ADDRESS OF arr TO p
    IF seeded = 0
        MOVE 1 TO seeded
        COMPUTE rnd = FUNCTION RANDOM(FUNCTION SECONDS-PAST-MIDNIGHT)
    END-IF
    MOVE arr-h TO h
    *> the live slots, in order
    MOVE 0 TO m
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE s = a-base(h) + i
        IF e-kt(s) NOT = 0
            ADD 1 TO m
            MOVE s TO ix(m)
        END-IF
    END-PERFORM
    *> Fisher-Yates shuffle of the slot numbers
    PERFORM VARYING i FROM m BY -1 UNTIL i < 2
        COMPUTE rnd = FUNCTION RANDOM
        COMPUTE j = rnd * i + 1
        IF j > i MOVE i TO j END-IF
        MOVE ix(i) TO t
        MOVE ix(j) TO ix(i)
        MOVE t TO ix(j)
    END-PERFORM
    *> the new array, keys renumbered from 0
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > m
        MOVE ix(i) TO s
        MOVE e-val(s) TO av
        CALL "arr_share" USING av
        CALL "arr_append" USING h2 av st
    END-PERFORM
    MOVE h2 TO arr-h
    CALL "bi_ret_bool" USING BI-CALL tru
    GOBACK.
END PROGRAM bi_shuffle.
