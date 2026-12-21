>>SOURCE FORMAT IS FREE
*> array_walk(array &$array, callable $callback [, mixed $arg]): calls the
*> callback with (value, key [, arg]) for each element; returns true.
*> A callback whose first parameter is by reference gets the element in a
*> box, and its change is stored back into the element. When the callback
*> assigns another array to the variable, the walk goes on over that array
*> from its first element (as PHP does); a non-array ends the walk.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_walk IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
COPY "cell.cpy" REPLACING ==:X:== BY ==wc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==x==.
01 args.
   05 arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 h       BINARY-LONG.
01 ok      BINARY-LONG.
01 i       BINARY-LONG.
01 n       BINARY-LONG.
01 slot    BINARY-LONG.
01 p       USAGE POINTER.
01 cbn-nm PIC X(32).
01 kind    BINARY-LONG.
01 fx      BINARY-LONG.
01 clos    BINARY-LONG.
01 cnm     PIC X(64).
01 rmask   BINARY-LONG.
01 byref   BINARY-LONG.
01 boxed   BINARY-LONG.
01 rs      BINARY-LONG.
01 bq      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_ref_array" USING BI-CALL one-n p ok
    IF ok = 0 GOBACK END-IF
    SET ADDRESS OF arr TO p
    CALL "bi_arg" USING BI-CALL two-n f
    MOVE "array_walk" TO cbn-nm
    CALL "cb_check_callable" USING f cbn-nm two-n ok 0
    IF ok = 0 GOBACK END-IF
    PERFORM CALLBACK-BYREF
    MOVE 0 TO n
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n x
        MOVE x TO arg(3)
        MOVE 3 TO n
    END-IF
    MOVE arr-h TO h
    MOVE 0 TO i
    PERFORM UNTIL i >= a-used(h) OR g-halt NOT = 0
        COMPUTE slot = a-base(h) + i
        MOVE 0 TO rs
        IF e-kt(slot) NOT = 0
            PERFORM WALK-ONE
        END-IF
        IF rs = 1
            MOVE arr-h TO h
            MOVE 0 TO i
        ELSE
            ADD 1 TO i
        END-IF
    END-PERFORM
    MOVE T-TRUE TO R-T
    GOBACK.

*> byref = 1 when the callback's first parameter is by reference
CALLBACK-BYREF.
    MOVE 0 TO byref rmask
    CALL "vm_resolve" USING f kind fx clos cnm
    IF kind = 1
        MOVE fn-refmask(fx) TO rmask
    END-IF
    IF kind = 2
        CALL "vm_refmask" USING cnm rmask
    END-IF
    DIVIDE rmask BY 2 GIVING bq REMAINDER byref.

*> one live element. A by-reference callback gets a box: a reference element
*> passes its own box; a plain one passes a new box whose value is stored
*> back afterwards. If the callback replaced the variable's array, nothing is
*> stored: rs = 1 makes the caller walk the new array; a non-array ends it.
WALK-ONE.
    CALL "arr_key" USING slot kv
    CALL "val_deref" USING e-val(slot) v
    MOVE v TO arg(1)
    MOVE kv TO arg(2)
    MOVE 0 TO boxed
    IF byref = 1
        IF e-t(slot) = T-REF
            MOVE e-val(slot) TO arg(1)
        ELSE
            MOVE v TO wc
            IF wc-t = T-ARRAY
                CALL "arr_share" USING wc
            END-IF
            CALL "vm_box" USING wc
            MOVE wc TO arg(1)
            MOVE 1 TO boxed
        END-IF
    END-IF
    IF n = 3
        CALL "vm_call" USING f three-n args res
    ELSE
        CALL "vm_call" USING f two-n args res
    END-IF
    *> the callback may run array_walk again (recursion), which re-points the
    *> LINKAGE item arr at its own variable: point it back at ours
    SET ADDRESS OF arr TO p
    IF g-halt NOT = 0 EXIT PARAGRAPH END-IF
    IF arr-t NOT = T-ARRAY
        CALL "unsupported" USING "array_walk when the callback makes the array not an array\"
        EXIT PARAGRAPH
    END-IF
    IF arr-h NOT = h
        MOVE 1 TO rs
        EXIT PARAGRAPH
    END-IF
    IF boxed = 1
        CALL "arr_sep" USING arr
        MOVE arr-h TO h
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            MOVE g-box(wc-h) TO e-val(slot)
            CALL "arr_share" USING e-val(slot)
        END-IF
    END-IF.
END PROGRAM bi_array_walk.
