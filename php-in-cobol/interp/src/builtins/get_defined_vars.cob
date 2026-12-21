>>SOURCE FORMAT IS FREE
*> get_defined_vars(): returns an array of the calling scope's variables, the
*> declared locals first (in declaration order, unset ones skipped) then the
*> dynamic variables made by extract() and the like. "this" is skipped.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_get_defined_vars.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==ev==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nv==.
01 one-n   BINARY-LONG VALUE 1.
01 ok      BINARY-LONG.
01 oh      BINARY-LONG.
01 f       BINARY-LONG.
01 fx      BINARY-LONG.
01 v       BINARY-LONG.
01 k       BINARY-LONG.
01 l       BINARY-LONG.
01 ix      BINARY-LONG.
01 i       BINARY-LONG.
01 slot    BINARY-LONG.
01 st      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "arr_alloc" USING oh
    MOVE g-fp TO f
    MOVE fr-func(f) TO fx
    PERFORM VARYING v FROM 1 BY 1 UNTIL v > fn-nlocals(fx)
        COMPUTE k = fn-vars(fx) + v - 1
        COMPUTE ix = fr-base(f) + v - 1
        IF vn-len(k) = 4 AND g-heap(vn-off(k):4) = "this"
            CONTINUE
        ELSE IF sk-t(ix) NOT = T-UNDEF
            MOVE T-STRING TO nv-t
            MOVE vn-off(k) TO nv-h
            MOVE vn-len(k) TO nv-i
            PERFORM ADD-VAR
        END-IF
        END-IF
    END-PERFORM
    IF fr-dyn(f) NOT = 0
        PERFORM VARYING i FROM 0 UNTIL i >= a-used(fr-dyn(f))
            COMPUTE slot = a-base(fr-dyn(f)) + i
            IF e-kt(slot) = 2 OR e-kt(slot) = 1
                CALL "arr_key" USING slot nm
                CALL "val_deref" USING e-val(slot) ev
                PERFORM ADD-CELL
            END-IF
        END-PERFORM
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE oh TO R-H
    MOVE 0 TO R-I
    GOBACK.

*> the local at ix, named by nv: copy its value into the result
ADD-VAR.
    MOVE g-stk(ix) TO ev
    CALL "val_deref" USING ev ev
    CALL "arr_norm_key" USING nv nm st
    PERFORM ADD-CELL.

ADD-CELL.
    CALL "arr_share" USING ev
    CALL "arr_set" USING oh nm ev.
END PROGRAM bi_get_defined_vars.
