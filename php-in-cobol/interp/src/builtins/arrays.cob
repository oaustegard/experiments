>>SOURCE FORMAT IS FREE
*> Array functions.

*> bi_array_arg BI-CALL n handle ok: argument n must be an array
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_arg.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 tn  PIC X(16).
01 msg PIC X(160).
01 ed  PIC Z9.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-n  BINARY-LONG.
01 p-h  BINARY-LONG.
01 p-ok BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-n p-h p-ok.
    CALL "bi_arg" USING BI-CALL p-n v
    MOVE 1 TO p-ok
    IF v-t = T-ARRAY
        MOVE v-h TO p-h
        GOBACK
    END-IF
    MOVE 0 TO p-ok p-h
    CALL "val_typename" USING v tn
    MOVE p-n TO ed
    MOVE SPACES TO msg
    STRING BI-NAME DELIMITED BY SPACE
        "(): Argument #" FUNCTION TRIM(ed) " must be of type array, " DELIMITED BY SIZE
        tn DELIMITED BY "\"
        " given\" DELIMITED BY SIZE INTO msg
    CALL "rt_throw" USING "TypeError\" msg
    GOBACK.
END PROGRAM bi_array_arg.

*> bi_ref_array BI-CALL n cell-pointer ok: by-reference array argument n,
*> separated so it can be modified in place
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ref_array.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i BINARY-LONG.
01 b BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-n  BINARY-LONG.
01 p-p  USAGE POINTER.
01 p-ok BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-n p-p p-ok.
    MOVE 0 TO p-ok
    IF p-n > BI-ARGC GOBACK END-IF
    COMPUTE i = BI-BASE + p-n - 1
    IF sk-t(i) = T-REF
        MOVE sk-h(i) TO b
        IF bx-t(b) NOT = T-ARRAY
            CALL "rt_throw" USING "TypeError\" "array function argument must be of type array\"
            GOBACK
        END-IF
        CALL "arr_sep" USING g-box(b)
        SET p-p TO ADDRESS OF g-box(b)
    ELSE
        IF sk-t(i) NOT = T-ARRAY
            CALL "rt_throw" USING "TypeError\" "array function argument must be of type array\"
            GOBACK
        END-IF
        CALL "arr_sep" USING g-stk(i)
        SET p-p TO ADDRESS OF g-stk(i)
    END-IF
    MOVE 1 TO p-ok
    GOBACK.
END PROGRAM bi_ref_array.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_count.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_ret_len" USING BI-CALL a-n(h)
    GOBACK.
END PROGRAM bi_count.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_sizeof.
DATA DIVISION.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    CALL "bi_count" USING BI-CALL
    GOBACK.
END PROGRAM bi_sizeof.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_push.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 i     BINARY-LONG.
01 h     BINARY-LONG.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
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
    PERFORM VARYING i FROM 2 BY 1 UNTIL i > BI-ARGC
        CALL "bi_arg" USING BI-CALL i v
        CALL "arr_share" USING v
        CALL "arr_append" USING h v st
    END-PERFORM
    CALL "bi_ret_len" USING BI-CALL a-n(h)
    GOBACK.
END PROGRAM bi_array_push.

*> arr_relink handle: after an in-place shift or unshift, renumber the integer
*> keys from 0 in slot order and rebuild the hash chains. Slots keep their
*> places (deleted ones stay), so slot indexes held by iterators stay valid.
IDENTIFICATION DIVISION.
PROGRAM-ID. arr_relink.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i    BINARY-LONG.
01 slot BINARY-LONG.
01 b    BINARY-LONG.
01 nxt  BINARY-DOUBLE SIGNED.
01 k.
   05 k-t BINARY-LONG.
   05 k-h BINARY-LONG.
   05 k-i BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 h BINARY-LONG.
PROCEDURE DIVISION USING h.
    IF a-flags(h) >= 2 SUBTRACT 2 FROM a-flags(h) END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-cap(h)
        MOVE 0 TO g-bkt(a-base(h) + i)
    END-PERFORM
    MOVE 0 TO nxt
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) = 1
            MOVE nxt TO e-ki(slot)
            ADD 1 TO nxt
        END-IF
    END-PERFORM
    MOVE nxt TO a-next(h)
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            IF e-kt(slot) = 1
                MOVE T-INT TO k-t
                MOVE 0 TO k-h
            ELSE
                MOVE T-STRING TO k-t
                MOVE e-kh(slot) TO k-h
            END-IF
            MOVE e-ki(slot) TO k-i
            CALL "arr_hash" USING k a-cap(h) b
            ADD a-base(h) TO b
            MOVE g-bkt(b) TO e-next(slot)
            MOVE slot TO g-bkt(b)
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM arr_relink.

*> array_pop (mode 1) and array_shift (mode 2)
IDENTIFICATION DIVISION.
PROGRAM-ID. array_take.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
01 one-n BINARY-LONG VALUE 1.
01 i     BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 slot  BINARY-LONG.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
01 taken BINARY-LONG.
01 p     USAGE POINTER.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-mode BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==arr==.
PROCEDURE DIVISION USING BI-CALL p-mode.
    CALL "bi_ref_array" USING BI-CALL one-n p ok
    IF ok = 0 GOBACK END-IF
    SET ADDRESS OF arr TO p
    MOVE arr-h TO h
    IF a-n(h) = 0 GOBACK END-IF
    IF p-mode = 1
        COMPUTE slot = a-base(h) + a-used(h) - 1
        PERFORM UNTIL e-kt(slot) NOT = 0
            SUBTRACT 1 FROM slot
        END-PERFORM
        CALL "val_deref" USING e-val(slot) v
        CALL "arr_key" USING slot kv
        IF kv-t = T-INT AND kv-i = a-next(h) - 1
            SUBTRACT 1 FROM a-next(h)
        END-IF
        CALL "arr_del" USING h kv
        MOVE 0 TO a-pos(h)
    ELSE
        *> shift works in place and keeps the slot positions, so a by-ref
        *> foreach over this array carries on at the next element
        MOVE 0 TO taken
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR taken = 1
            COMPUTE slot = a-base(h) + i
            IF e-kt(slot) NOT = 0
                MOVE 1 TO taken
                CALL "val_deref" USING e-val(slot) v
                CALL "arr_key" USING slot kv
                CALL "arr_del" USING h kv
            END-IF
        END-PERFORM
        CALL "arr_relink" USING h
        MOVE 0 TO a-pos(h)
    END-IF
    MOVE v TO BI-RESULT
    GOBACK.
END PROGRAM array_take.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_pop.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "array_take" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_array_pop.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_shift.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 2.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "array_take" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_array_shift.

*> array_keys (mode 1) and array_values (mode 2)
IDENTIFICATION DIVISION.
PROGRAM-ID. array_project.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 i     BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 slot  BINARY-LONG.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-mode BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-mode.
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            IF p-mode = 1
                CALL "arr_key" USING slot v
            ELSE
                CALL "val_deref" USING e-val(slot) v
                CALL "arr_share" USING v
            END-IF
            CALL "arr_append" USING h2 v st
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM array_project.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_keys.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "array_project" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_array_keys.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_values.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 2.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "array_project" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_array_values.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_in_array.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==needle==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sv==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 i     BINARY-LONG.
01 h     BINARY-LONG.
01 slot  BINARY-LONG.
01 ok    BINARY-LONG.
01 strict-f BINARY-LONG.
01 flag  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n needle
    CALL "bi_array_arg" USING BI-CALL two-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL three-n sv
    CALL "val_bool" USING sv strict-f
    MOVE 0 TO flag
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR flag = 1
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "val_deref" USING e-val(slot) v
            IF strict-f = 1
                CALL "val_ident" USING needle v flag
            ELSE
                CALL "val_eq" USING needle v flag
            END-IF
        END-IF
    END-PERFORM
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_in_array.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_key_exists.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 h     BINARY-LONG.
01 slot  BINARY-LONG.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
01 flag  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n k
    CALL "bi_array_arg" USING BI-CALL two-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_norm_key" USING k nk st
    MOVE 0 TO flag
    IF st = 0
        CALL "arr_find" USING h nk slot
        IF slot NOT = 0 MOVE 1 TO flag END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_array_key_exists.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_key_exists.
DATA DIVISION.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    CALL "bi_array_key_exists" USING BI-CALL
    GOBACK.
END PROGRAM bi_key_exists.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_range.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==b==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cs==.
COPY "cell.cpy" REPLACING ==:X:== BY ==na==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nb==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 h     BINARY-LONG.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
01 cur   BINARY-DOUBLE SIGNED.
01 lo    BINARY-DOUBLE SIGNED.
01 hi    BINARY-DOUBLE SIGNED.
01 stp   BINARY-DOUBLE SIGNED.
01 n     BINARY-LONG.
01 i     BINARY-LONG.
01 fa    BINARY-DOUBLE UNSIGNED.
01 fb    BINARY-DOUBLE UNSIGNED.
01 fs    BINARY-DOUBLE UNSIGNED.
01 fc    BINARY-DOUBLE UNSIGNED.
01 fcs   REDEFINES fc BINARY-DOUBLE SIGNED.
01 fi    BINARY-DOUBLE UNSIGNED.
01 cres  BINARY-LONG.
01 isf   BINARY-LONG.
01 sign-up BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n a
    CALL "bi_arg" USING BI-CALL two-n b
    MOVE T-INT TO cs-t
    MOVE 1 TO cs-i
    IF BI-ARGC = 3 CALL "bi_arg" USING BI-CALL three-n cs END-IF
    CALL "arr_alloc" USING h
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    *> single character ranges such as range('a', 'e')
    IF a-t = T-STRING AND b-t = T-STRING AND a-i >= 1 AND b-i >= 1
        CALL "val_numstr" USING a na st
        IF st NOT = 0
            PERFORM LETTERS
            GOBACK
        END-IF
    END-IF
    CALL "val_num" USING a na st
    CALL "val_num" USING b nb st
    CALL "val_num" USING cs nc st
    MOVE 0 TO isf
    IF na-t = T-FLOAT OR nb-t = T-FLOAT OR nc-t = T-FLOAT MOVE 1 TO isf END-IF
    IF isf = 0
        PERFORM INT-RANGE
    ELSE
        PERFORM FLOAT-RANGE
    END-IF
    GOBACK.

LETTERS.
    MOVE FUNCTION ORD(g-heap(a-h:1)) TO lo
    MOVE FUNCTION ORD(g-heap(b-h:1)) TO hi
    CALL "val_int" USING cs stp
    IF stp < 0 COMPUTE stp = 0 - stp END-IF
    IF stp = 0 MOVE 1 TO stp END-IF
    IF lo > hi COMPUTE stp = 0 - stp END-IF
    MOVE lo TO cur
    PERFORM UNTIL (stp > 0 AND cur > hi) OR (stp < 0 AND cur < hi)
        MOVE FUNCTION CHAR(cur) TO g-heap(g-htop:1)
        MOVE T-STRING TO v-t
        MOVE g-htop TO v-h
        MOVE 1 TO v-i
        ADD 1 TO g-htop
        CALL "arr_append" USING h v st
        ADD stp TO cur
    END-PERFORM.

INT-RANGE.
    MOVE na-i TO lo
    MOVE nb-i TO hi
    MOVE nc-i TO stp
    IF stp < 0 COMPUTE stp = 0 - stp END-IF
    IF stp = 0
        CALL "rt_throw" USING "ValueError\" "range(): Argument #3 ($step) cannot be 0\"
        EXIT PARAGRAPH
    END-IF
    IF lo > hi COMPUTE stp = 0 - stp END-IF
    MOVE lo TO cur
    MOVE 0 TO n
    PERFORM UNTIL (stp > 0 AND cur > hi) OR (stp < 0 AND cur < hi) OR g-halt NOT = 0
        MOVE T-INT TO v-t
        MOVE 0 TO v-h
        MOVE cur TO v-i
        CALL "arr_append" USING h v st
        ADD stp TO cur
        ADD 1 TO n
        IF n > 500000
            CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        END-IF
    END-PERFORM.

FLOAT-RANGE.
    CALL "val_float" USING na fa
    CALL "val_float" USING nb fb
    CALL "val_float" USING nc fs
    IF fs >= 9223372036854775808 SUBTRACT 9223372036854775808 FROM fs END-IF
    IF fs = 0
        CALL "rt_throw" USING "ValueError\" "range(): Argument #3 ($step) cannot be 0\"
        EXIT PARAGRAPH
    END-IF
    CALL "fp_cmp" USING fa fb cres
    MOVE 1 TO sign-up
    IF cres > 0
        MOVE 0 TO sign-up
    END-IF
    PERFORM VARYING n FROM 0 BY 1 UNTIL n > 500000 OR g-halt NOT = 0
        MOVE n TO cur
        CALL "fp_from_int" USING cur fi
        CALL "fp_mul" USING fi fs fc
        IF sign-up = 1
            CALL "fp_add" USING fa fc fc
            CALL "fp_cmp" USING fc fb cres
            IF cres > 0 EXIT PERFORM END-IF
        ELSE
            CALL "fp_sub" USING fa fc fc
            CALL "fp_cmp" USING fc fb cres
            IF cres < 0 EXIT PERFORM END-IF
        END-IF
        MOVE T-FLOAT TO v-t
        MOVE 0 TO v-h
        MOVE fcs TO v-i
        CALL "arr_append" USING h v st
    END-PERFORM.
END PROGRAM bi_range.

*> internal array pointer: ptr_op BI-CALL mode
*> 1 current, 2 next, 3 reset, 4 end, 5 key, 6 prev
IDENTIFICATION DIVISION.
PROGRAM-ID. ptr_op.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 zero-n BINARY-LONG VALUE 0.
01 h     BINARY-LONG.
01 slot  BINARY-LONG.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 b     BINARY-LONG.
01 n     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-mode BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-mode.
    IF BI-ARGC < 1 GOBACK END-IF
    *> work on the variable's own array: the pointer must persist
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    EVALUATE p-mode
        WHEN 2
            IF a-pos(h) < a-used(h)
                MOVE a-pos(h) TO n
                CALL "arr_next" USING h n
                IF n >= 0 COMPUTE a-pos(h) = n + 1 END-IF
            END-IF
        WHEN 3 MOVE 0 TO a-pos(h)
        WHEN 4
            COMPUTE n = a-used(h) - 1
            PERFORM UNTIL n < 0
                COMPUTE slot = a-base(h) + n
                IF e-kt(slot) NOT = 0 EXIT PERFORM END-IF
                SUBTRACT 1 FROM n
            END-PERFORM
            IF n >= 0 MOVE n TO a-pos(h) END-IF
        WHEN 6
            COMPUTE n = a-pos(h) - 1
            PERFORM UNTIL n < 0
                COMPUTE slot = a-base(h) + n
                IF e-kt(slot) NOT = 0 EXIT PERFORM END-IF
                SUBTRACT 1 FROM n
            END-PERFORM
            IF n < 0 MOVE a-used(h) TO a-pos(h) ELSE MOVE n TO a-pos(h) END-IF
        WHEN OTHER CONTINUE
    END-EVALUATE
    MOVE a-pos(h) TO n
    IF n < a-used(h)
        CALL "arr_next" USING h n
    ELSE
        MOVE -1 TO n
    END-IF
    IF n < 0
        IF p-mode NOT = 5
            CALL "bi_ret_bool" USING BI-CALL zero-n
        END-IF
        GOBACK
    END-IF
    COMPUTE slot = a-base(h) + n
    IF p-mode = 5
        CALL "arr_key" USING slot BI-RESULT
    ELSE
        CALL "val_deref" USING e-val(slot) BI-RESULT
    END-IF
    GOBACK.
END PROGRAM ptr_op.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_current.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "ptr_op" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_current.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_next.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 2.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "ptr_op" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_next.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_reset.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 3.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "ptr_op" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_reset.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_end.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 4.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "ptr_op" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_end.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_key.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 5.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "ptr_op" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_key.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_prev.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 6.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 1 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "ptr_op" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_prev.

*> ---- callbacks -----------------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_call_user_func IS RECURSIVE.
DATA DIVISION.
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
01 args.
   05 arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 one-n BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 n     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    IF BI-ARGC < 1 GOBACK END-IF
    MOVE 1 TO one-n
    CALL "bi_arg" USING BI-CALL one-n f
    COMPUTE n = BI-ARGC - 1
    IF n > 16 MOVE 16 TO n END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > n
        COMPUTE j = i + 1
        CALL "bi_arg" USING BI-CALL j arg(i)
    END-PERFORM
    CALL "vm_call" USING f n args BI-RESULT
    GOBACK.
END PROGRAM bi_call_user_func.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_call_user_func_array IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
01 args.
   05 arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 one-n BINARY-LONG.
01 two-n BINARY-LONG.
01 h     BINARY-LONG.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 slot  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE 1 TO one-n
    MOVE 2 TO two-n
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n f
    CALL "bi_array_arg" USING BI-CALL two-n h ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO n
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR n >= 16
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            ADD 1 TO n
            MOVE e-val(slot) TO arg(n)
        END-IF
    END-PERFORM
    CALL "vm_call" USING f n args BI-RESULT
    GOBACK.
END PROGRAM bi_call_user_func_array.

*> array_map(callback, array) with one array; keys are preserved for one array
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_map IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 args.
   05 arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 one-n BINARY-LONG.
01 two-n BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE 1 TO one-n
    MOVE 2 TO two-n
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n f
    CALL "bi_array_arg" USING BI-CALL two-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR g-halt NOT = 0
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kv
            IF f-t = T-NULL
                CALL "val_deref" USING e-val(slot) res
            ELSE
                CALL "val_deref" USING e-val(slot) arg(1)
                CALL "vm_call" USING f one-n args res
            END-IF
            CALL "arr_share" USING res
            CALL "arr_set" USING h2 kv res
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_map.

*> array_filter(array [, callback [, mode]]), keys preserved
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_filter IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 args.
   05 arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 one-n BINARY-LONG.
01 two-n BINARY-LONG.
01 three-n BINARY-LONG.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 flag  BINARY-LONG.
01 slot  BINARY-LONG.
01 how   BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE 1 TO one-n
    MOVE 2 TO two-n
    MOVE 3 TO three-n
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL two-n f
    CALL "bi_int" USING BI-CALL three-n how
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR g-halt NOT = 0
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kv
            CALL "val_deref" USING e-val(slot) v
            IF f-t = T-NULL
                CALL "val_bool" USING v flag
            ELSE
                EVALUATE how
                    WHEN 2
                        MOVE kv TO arg(1)
                        MOVE 1 TO n
                    WHEN 1
                        MOVE v TO arg(1)
                        MOVE kv TO arg(2)
                        MOVE 2 TO n
                    WHEN OTHER
                        MOVE v TO arg(1)
                        MOVE 1 TO n
                END-EVALUATE
                CALL "vm_call" USING f n args res
                CALL "val_bool" USING res flag
            END-IF
            IF flag = 1
                CALL "arr_share" USING v
                CALL "arr_set" USING h2 kv v
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_filter.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_array_merge.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 st    BINARY-LONG.
01 slot  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING n FROM 1 BY 1 UNTIL n > BI-ARGC
        CALL "bi_array_arg" USING BI-CALL n h ok
        IF ok = 0 GOBACK END-IF
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
            COMPUTE slot = a-base(h) + i
            IF e-kt(slot) NOT = 0
                CALL "val_deref" USING e-val(slot) v
                CALL "arr_share" USING v
                IF e-kt(slot) = 1
                    CALL "arr_append" USING h2 v st
                ELSE
                    CALL "arr_key" USING slot kv
                    CALL "arr_set" USING h2 kv v
                END-IF
            END-IF
        END-PERFORM
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_array_merge.
