>>SOURCE FORMAT IS FREE
*> array_walk_recursive(array &$array, callable $callback [, mixed $arg]): calls
*> callback(value, key [, arg]) for every non-array element, descending into
*> nested arrays. The callback's changes to its value argument are written
*> back into the array (by-reference parameters). Returns true.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_walk_recursive.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ext==.
01 args.
   05 arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG.
01 three-n BINARY-LONG.
01 p     USAGE POINTER.
01 ok    BINARY-LONG.
01 n     BINARY-LONG.
01 cbn-nm PIC X(32).
LINKAGE SECTION.
COPY "bicall.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    MOVE 2 TO two-n
    MOVE 3 TO three-n
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_ref_array" USING BI-CALL one-n p ok
    IF ok = 0 GOBACK END-IF
    SET ADDRESS OF arr TO p
    CALL "bi_arg" USING BI-CALL two-n f
    MOVE "array_walk_recursive" TO cbn-nm
    CALL "cb_check_callable" USING f cbn-nm two-n ok 0
    IF ok = 0 GOBACK END-IF
    MOVE 2 TO n
    IF BI-ARGC = 3
        CALL "bi_arg" USING BI-CALL three-n ext
        MOVE 3 TO n
    END-IF
    CALL "bi_awr_walk" USING arr f n ext args
    MOVE T-TRUE TO R-T
    GOBACK.
END PROGRAM bi_array_walk_recursive.

*> walks the array in cell lc (separated first, so writes are private to it);
*> recurses into nested arrays. largs is the caller's table.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_awr_walk IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==wc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 h     BINARY-LONG.
01 bx    BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==lc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==lf==.
01 ln    BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==lext==.
01 largs.
   05 larg OCCURS 16 TIMES.
      10 filler PIC X(16).
PROCEDURE DIVISION USING lc lf ln lext largs.
    IF lc-t = T-REF
        MOVE lc-h TO bx
        SET ADDRESS OF lc TO ADDRESS OF g-box(bx)
    END-IF
    IF lc-t NOT = T-ARRAY GOBACK END-IF
    CALL "arr_sep" USING lc
    MOVE lc-h TO h
    PERFORM VARYING i FROM 0 BY 1
            UNTIL i >= a-used(h) OR g-halt NOT = 0 OR lc-t NOT = T-ARRAY
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            IF e-t(slot) = T-REF
                MOVE e-h(slot) TO bx
                IF bx-t(bx) = T-ARRAY
                    CALL "bi_awr_walk" USING g-box(bx) lf ln lext largs
                ELSE
                    PERFORM LEAF-REF
                END-IF
            ELSE
                IF e-t(slot) = T-ARRAY
                    CALL "bi_awr_walk" USING e-val(slot) lf ln lext largs
                ELSE
                    PERFORM LEAF-VAL
                END-IF
            END-IF
        END-IF
    END-PERFORM
    *> a callback that replaced the array being walked ends the walk
    IF lc-t NOT = T-ARRAY AND g-halt = 0
        CALL "rt_throw" USING
            "TypeError\" "Iterated value is no longer an array or object\"
    END-IF
    GOBACK.

*> a reference element: the callee's by-reference parameter gets the reference
LEAF-REF.
    MOVE e-val(slot) TO larg(1)
    PERFORM LEAF-CALL.

*> a plain element: box it for the call, then store the callee's result back
LEAF-VAL.
    MOVE e-val(slot) TO wc
    CALL "vm_box" USING wc
    MOVE wc TO larg(1)
    PERFORM LEAF-CALL
    IF g-halt = 0
        MOVE g-box(wc-h) TO e-val(slot)
    END-IF.

LEAF-CALL.
    CALL "arr_key" USING slot larg(2)
    IF ln = 3
        MOVE lext TO larg(3)
    END-IF
    CALL "vm_call" USING lf ln largs res.
END PROGRAM bi_awr_walk.
