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
PROGRAM-ID. bi_count IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 total BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==m==.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n m
    IF m-t = T-UOBJ
        CALL "vm_count_object" USING m BI-RESULT ok
        IF ok = 1 GOBACK END-IF
    END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n m
        IF m-t = T-INT AND m-i NOT = 0 AND m-i NOT = 1
            CALL "rt_throw" USING "ValueError\" "count(): Argument #2 ($mode) must be either COUNT_NORMAL or COUNT_RECURSIVE\"
            GOBACK
        END-IF
        IF (m-t = T-INT AND m-i = 1) OR m-t = T-TRUE
            MOVE 0 TO total
            CALL "bi_count_rec" USING h total
            CALL "bi_ret_len" USING BI-CALL total
            GOBACK
        END-IF
    END-IF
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
COPY "cell.cpy" REPLACING ==:X:== BY ==needle==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sv==.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 strict-f BINARY-LONG.
01 srch-on   BINARY-LONG.
01 hit      BINARY-LONG.
01 scanned  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-mode BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-mode.
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    *> array_keys($a, $srch-on, $strict): keep only the keys whose value matches
    MOVE 0 TO srch-on
    IF p-mode = 1 AND BI-ARGC >= 2
        MOVE 1 TO srch-on
        CALL "bi_arg" USING BI-CALL two-n needle
        MOVE 0 TO strict-f
        IF BI-ARGC >= 3
            CALL "bi_arg" USING BI-CALL three-n sv
            CALL "val_bool" USING sv strict-f
        END-IF
    END-IF
    CALL "arr_alloc" USING h2
    MOVE 0 TO scanned
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            MOVE 1 TO hit
            IF srch-on = 1
                CALL "val_deref" USING e-val(slot) v
                IF strict-f = 1
                    CALL "val_ident" USING needle v hit
                ELSE
                    CALL "val_eq" USING needle v hit
                END-IF
            END-IF
            IF hit = 1
                IF p-mode = 1
                    CALL "arr_key" USING slot v
                ELSE
                    *> a reference with another holder is kept, so var_dump shows &
                    CALL "arr_elem_val" USING slot h v scanned
                    CALL "arr_share" USING v
                END-IF
                CALL "arr_append" USING h2 v st
            END-IF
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
COPY "cell.cpy" REPLACING ==:X:== BY ==ck==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sx==.
01 ck-n    BINARY-LONG.
01 ck-nd   PIC 9.
01 ck-nm   PIC X(8).
01 ck-bits BINARY-DOUBLE UNSIGNED.
01 ck-q    BINARY-DOUBLE UNSIGNED.
01 ck-e    BINARY-LONG.
01 ck-msg  PIC X(200).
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
    *> an empty start is cast to 0 with a warning; a single-byte end then
    *> cannot pair with it, so the end is cast to 0 as well
    IF a-t = T-STRING AND a-i = 0
        CALL "rt_warn" USING "range(): Argument #1 ($start) must not be empty, casted to 0\"
        MOVE T-INT TO a-t
        MOVE 0 TO a-h
        MOVE 0 TO a-i
        IF b-t = T-STRING AND b-i = 1
            CALL "rt_warn" USING "range(): Argument #1 ($start) must be a single byte string if argument #2 ($end) is a single byte string, argument #2 ($end) converted to 0\"
            MOVE T-INT TO b-t
            MOVE 0 TO b-h
            MOVE 0 TO b-i
        END-IF
    END-IF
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
    *> the magnitude of PHP_INT_MIN does not fit in an int step
    IF stp = -9223372036854775807 - 1
        CALL "rt_throw" USING "ValueError\" "range(): Argument #3 ($step) must be greater than 0\"
        EXIT PARAGRAPH
    END-IF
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
    END-PERFORM.

*> INF and NAN are not finite: range() throws for them
FINITE-CHECK.
    IF ck-t NOT = T-FLOAT EXIT PARAGRAPH END-IF
    CALL "val_float" USING ck ck-bits
    DIVIDE ck-bits BY 4503599627370496 GIVING ck-q
    COMPUTE ck-e = FUNCTION MOD(ck-q, 2048)
    IF ck-e NOT = 2047 EXIT PARAGRAPH END-IF
    EVALUATE ck-n
        WHEN 1 MOVE "$start" TO ck-nm
        WHEN 2 MOVE "$end" TO ck-nm
        WHEN OTHER MOVE "$step" TO ck-nm
    END-EVALUATE
    MOVE ck-n TO ck-nd
    CALL "val_str" USING ck sx
    MOVE SPACES TO ck-msg
    STRING "range(): Argument #" DELIMITED BY SIZE
        ck-nd DELIMITED BY SIZE
        " (" DELIMITED BY SIZE
        ck-nm DELIMITED BY SPACE
        ") must be a finite number, " DELIMITED BY SIZE
        g-heap(sx-h:sx-i) DELIMITED BY SIZE
        " provided\" DELIMITED BY SIZE
        INTO ck-msg
    CALL "rt_throw" USING "ValueError\" ck-msg.

FLOAT-RANGE.
    MOVE na TO ck
    MOVE 1 TO ck-n
    PERFORM FINITE-CHECK
    IF g-halt NOT = 0 EXIT PARAGRAPH END-IF
    MOVE nb TO ck
    MOVE 2 TO ck-n
    PERFORM FINITE-CHECK
    IF g-halt NOT = 0 EXIT PARAGRAPH END-IF
    MOVE nc TO ck
    MOVE 3 TO ck-n
    PERFORM FINITE-CHECK
    IF g-halt NOT = 0 EXIT PARAGRAPH END-IF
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

*> array_map(callback, array [, array...]). One array keeps its keys; several
*> arrays are walked together by position (shorter ones padded with NULL) and
*> the result is a list. A NULL callback with several arrays gives a list of rows.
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
COPY "cell.cpy" REPLACING ==:X:== BY ==nc==.
01 args.
   05 arg OCCURS 16 TIMES.
      10 filler PIC X(16).
01 one-n BINARY-LONG.
01 two-n BINARY-LONG.
01 fn-nm PIC X(32).
01 h     BINARY-LONG.
01 h2    BINARY-LONG.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 nar   BINARY-LONG.
01 k     BINARY-LONG.
01 nk    BINARY-LONG.
01 more  BINARY-LONG.
01 st    BINARY-LONG.
01 tup   BINARY-LONG.
01 scanned BINARY-LONG.
01 hs.
   05 hk  BINARY-LONG OCCURS 16 TIMES.
   05 cur BINARY-LONG OCCURS 16 TIMES.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE 1 TO one-n
    MOVE 2 TO two-n
    CALL "bi_argc" USING BI-CALL two-n -1 ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n f
    MOVE "array_map" TO fn-nm
    CALL "cb_check_callable" USING f fn-nm one-n ok 1
    IF ok = 0 GOBACK END-IF
    IF BI-ARGC > 2
        PERFORM MAP-MULTI
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL two-n h ok
    IF ok = 0 GOBACK END-IF
    IF f-t = T-NULL
        *> array_map(null, $a) is a copy of $a: the same array, shared, as in
        *> PHP, so a reference that leads back to $a is *RECURSION* in var_dump
        MOVE T-ARRAY TO R-T
        MOVE h TO R-H
        MOVE 0 TO R-I
        CALL "arr_share" USING BI-RESULT
        GOBACK
    END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR g-halt NOT = 0
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kv
            CALL "val_deref" USING e-val(slot) arg(1)
            CALL "vm_call" USING f one-n args res
            CALL "arr_share" USING res
            CALL "arr_set" USING h2 kv res
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.

*> several arrays: argument 2 .. BI-ARGC, walked position by position
MAP-MULTI.
    COMPUTE nar = BI-ARGC - 1
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > nar OR ok = 0
        COMPUTE nk = k + 1
        CALL "bi_array_arg" USING BI-CALL nk hk(k) ok
        MOVE 0 TO cur(k)
        IF ok NOT = 0
            CALL "arr_next" USING hk(k) cur(k)
        END-IF
    END-PERFORM
    IF ok = 0 EXIT PARAGRAPH END-IF
    CALL "arr_alloc" USING h2
    MOVE 0 TO scanned
    PERFORM UNTIL g-halt NOT = 0
        MOVE 0 TO more
        PERFORM VARYING k FROM 1 BY 1 UNTIL k > nar
            IF cur(k) >= 0
                COMPUTE slot = a-base(hk(k)) + cur(k)
                IF f-t = T-NULL
                    *> a NULL callback keeps each row's references
                    CALL "arr_elem_val" USING slot hk(k) arg(k) scanned
                    CALL "arr_share" USING arg(k)
                ELSE
                    CALL "val_deref" USING e-val(slot) arg(k)
                END-IF
                MOVE 1 TO more
                COMPUTE nk = cur(k) + 1
                CALL "arr_next" USING hk(k) nk
                MOVE nk TO cur(k)
            ELSE
                MOVE T-NULL TO nc-t
                MOVE 0 TO nc-h
                MOVE 0 TO nc-i
                MOVE nc TO arg(k)
            END-IF
        END-PERFORM
        IF more = 0 EXIT PERFORM END-IF
        IF f-t = T-NULL
            CALL "arr_alloc" USING tup
            PERFORM VARYING k FROM 1 BY 1 UNTIL k > nar
                CALL "arr_append" USING tup arg(k) st
            END-PERFORM
            MOVE T-ARRAY TO res-t
            MOVE tup TO res-h
            MOVE 0 TO res-i
        ELSE
            CALL "vm_call" USING f nar args res
        END-IF
        CALL "arr_share" USING res
        CALL "arr_append" USING h2 res st
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H.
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
01 fn-nm PIC X(32).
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
    MOVE "array_filter" TO fn-nm
    CALL "cb_check_callable" USING f fn-nm two-n ok 1
    IF ok = 0 GOBACK END-IF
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
                *> keep the reference itself, so var_dump shows &
                CALL "arr_set" USING h2 kv e-val(slot)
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
01 total BINARY-DOUBLE SIGNED.
01 scanned BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    *> first pass: validate the arguments and count the total elements
    MOVE 0 TO total
    PERFORM VARYING n FROM 1 BY 1 UNTIL n > BI-ARGC
        CALL "bi_array_arg" USING BI-CALL n h ok
        IF ok = 0 GOBACK END-IF
        ADD a-n(h) TO total
    END-PERFORM
    IF total >= 2147483648
        CALL "rt_throw" USING "Error\"
            "The total number of elements must be lower than 2147483648\"
        GOBACK
    END-IF
    CALL "arr_alloc" USING h2
    MOVE 0 TO scanned
    PERFORM VARYING n FROM 1 BY 1 UNTIL n > BI-ARGC
        CALL "bi_array_arg" USING BI-CALL n h ok
        IF ok = 0 GOBACK END-IF
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
            COMPUTE slot = a-base(h) + i
            IF e-kt(slot) NOT = 0
                *> a reference with another holder is kept, so var_dump shows &
                CALL "arr_elem_val" USING slot h v scanned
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
