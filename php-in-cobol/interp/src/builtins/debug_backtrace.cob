>>SOURCE FORMAT IS FREE
*> debug_backtrace(): one entry per user-function frame, innermost first,
*> each with file, line, function and args (the arguments as passed).
*> bt_frame_args: the argument array of frame p-k into p-h.
IDENTIFICATION DIVISION.
PROGRAM-ID. bt_frame_args.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 np    BINARY-LONG.
01 n     BINARY-LONG.
01 fx    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 slot  BINARY-LONG.
01 st    BINARY-LONG.
LINKAGE SECTION.
01 p-k BINARY-LONG.
01 p-h BINARY-LONG.
PROCEDURE DIVISION USING p-k p-h.
    CALL "arr_alloc" USING p-h
    MOVE fr-func(p-k) TO fx
    MOVE fn-nparams(fx) TO np
    MOVE fr-argc(p-k) TO n
    IF fn-variad(fx) = 1 SUBTRACT 1 FROM np END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > n OR i > np
        COMPUTE j = fr-base(p-k) + i - 1
        CALL "val_deref" USING g-stk(j) v
        CALL "arr_share" USING v
        CALL "arr_append" USING p-h v st
    END-PERFORM
    IF n > np
        IF fn-variad(fx) = 1
            COMPUTE j = fr-base(p-k) + np
            IF sk-t(j) = T-ARRAY
                MOVE sk-h(j) TO j
                PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(j)
                    COMPUTE slot = a-base(j) + i
                    CALL "val_deref" USING e-val(slot) v
                    CALL "arr_append" USING p-h v st
                END-PERFORM
            END-IF
        ELSE
            MOVE fr-extra(p-k) TO j
            IF j NOT = 0
                PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(j)
                    COMPUTE slot = a-base(j) + i
                    CALL "val_deref" USING e-val(slot) v
                    CALL "arr_append" USING p-h v st
                END-PERFORM
            END-IF
        END-IF
    END-IF
    GOBACK.
END PROGRAM bt_frame_args.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_debug_backtrace.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
01 h     BINARY-LONG.
01 fh    BINARY-LONG.
01 ah    BINARY-LONG.
01 k     BINARY-LONG.
01 fx    BINARY-LONG.
01 st    BINARY-LONG.
01 nl    BINARY-LONG.
01 kname PIC X(16).
01 fname PIC X(64).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "arr_alloc" USING h
    PERFORM VARYING k FROM g-fp BY -1 UNTIL k < 2
        CALL "arr_alloc" USING fh
        MOVE "file" TO kname
        PERFORM SET-KEY
        CALL "str_make" USING g-filepath g-filelen v
        CALL "arr_set" USING fh kc v
        MOVE "line" TO kname
        PERFORM SET-KEY
        MOVE 0 TO v-h
        MOVE T-INT TO v-t
        MOVE fr-line(k) TO v-i
        CALL "arr_set" USING fh kc v
        MOVE "function" TO kname
        PERFORM SET-KEY
        MOVE fr-func(k) TO fx
        MOVE SPACES TO fname
        MOVE FUNCTION TRIM(fn-name(fx) TRAILING) TO fname
        MOVE FUNCTION LENGTH(FUNCTION TRIM(fn-name(fx) TRAILING)) TO nl
        IF nl > 0
            CALL "str_make" USING fname nl v
        ELSE
            CALL "str_make" USING fname 1 v
        END-IF
        CALL "arr_set" USING fh kc v
        MOVE "args" TO kname
        PERFORM SET-KEY
        CALL "bt_frame_args" USING k ah
        MOVE 0 TO v-i
        MOVE 0 TO v-h
        MOVE T-ARRAY TO v-t
        MOVE ah TO v-h
        CALL "arr_set" USING fh kc v
        MOVE T-ARRAY TO v-t
        MOVE fh TO v-h
        CALL "arr_append" USING h v st
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.

SET-KEY.
    MOVE FUNCTION LENGTH(FUNCTION TRIM(kname TRAILING)) TO nl
    IF nl < 1 MOVE 1 TO nl END-IF
    CALL "str_make" USING kname nl kc.
END PROGRAM bi_debug_backtrace.
