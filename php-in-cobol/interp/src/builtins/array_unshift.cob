>>SOURCE FORMAT IS FREE
*> array_unshift(array &$array, mixed ...$values): the values go to the front,
*> the integer keys are renumbered (string keys stay). Returns the new count.
*> The array keeps its handle: the slots move back by k in a new block, so a
*> by-ref foreach over it (its stack entry holds a slot index) finds its place.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_unshift.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 i     BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 s     BINARY-LONG.
01 d     BINARY-LONG.
01 k     BINARY-LONG.
01 used  BINARY-LONG.
01 cap   BINARY-LONG.
01 nb    BINARY-LONG.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
01 snap  BINARY-LONG.
01 p     USAGE POINTER.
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
    MOVE arr-h TO h
    COMPUTE k = BI-ARGC - 1
    *> the new values, in their own array first
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 2 BY 1 UNTIL i > BI-ARGC
        CALL "bi_arg" USING BI-CALL i v
        IF v-t = T-ARRAY AND v-h = h
            *> the array is its own new value: store a copy of it as it is now
            CALL "arr_clone" USING h snap
            MOVE snap TO v-h
        END-IF
        CALL "arr_share" USING v
        CALL "arr_append" USING h2 v st
    END-PERFORM
    *> new block: the k new slots, then the old slots (deleted ones too)
    COMPUTE used = a-used(h) + k
    MOVE a-cap(h) TO cap
    PERFORM UNTIL cap >= used
        MULTIPLY 2 BY cap
    END-PERFORM
    IF g-nent + cap >= 2999000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        GOBACK
    END-IF
    MOVE g-nent TO nb
    ADD cap TO g-nent
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= k
        COMPUTE s = a-base(h2) + i
        COMPUTE d = nb + i
        MOVE g-ent(s) TO g-ent(d)
    END-PERFORM
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE s = a-base(h) + i
        COMPUTE d = nb + k + i
        MOVE g-ent(s) TO g-ent(d)
    END-PERFORM
    MOVE nb TO a-base(h)
    MOVE cap TO a-cap(h)
    MOVE used TO a-used(h)
    ADD k TO a-n(h)
    CALL "arr_relink" USING h
    *> every by-ref foreach over this array now sees its next slot k places on
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > g-sp
        IF sk-t(i) = T-ITER AND sk-h(i) = h
            ADD k TO sk-i(i)
        END-IF
    END-PERFORM
    CALL "bi_ret_len" USING BI-CALL a-n(h)
    GOBACK.
END PROGRAM bi_array_unshift.
