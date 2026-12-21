>>SOURCE FORMAT IS FREE
*> compact(name-or-array, ...): returns an array of the calling scope's
*> variables named by the arguments (strings, or arrays of strings; one
*> level of nesting). Undefined names warn and are skipped.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_compact.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==av==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ev==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
01 one-n   BINARY-LONG VALUE 1.
01 ok      BINARY-LONG.
01 oh      BINARY-LONG.
01 ah      BINARY-LONG.
01 n       BINARY-LONG.
01 i       BINARY-LONG.
01 slot    BINARY-LONG.
01 st      BINARY-LONG.
01 f       BINARY-LONG.
01 fx      BINARY-LONG.
01 v       BINARY-LONG.
01 k       BINARY-LONG.
01 l       BINARY-LONG.
01 ix      BINARY-LONG.
01 dslot   BINARY-LONG.
01 found   BINARY-LONG.
01 tn      PIC X(16).
01 ed      PIC Z9.
01 msg     PIC X(200).
01 mp      BINARY-LONG.
01 sp      BINARY-LONG.
01 q       BINARY-LONG.
01 stk-tab.
   05 stk-ent OCCURS 64 TIMES.
      10 stk-h BINARY-LONG.
      10 stk-i BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "arr_alloc" USING oh
    MOVE g-fp TO f
    MOVE fr-func(f) TO fx
    PERFORM VARYING n FROM 1 BY 1 UNTIL n > BI-ARGC
        CALL "bi_arg" USING BI-CALL n av
        IF av-t = T-STRING
            PERFORM ADD-NAME
        ELSE IF av-t = T-ARRAY
            PERFORM WALK-ARRAY
        ELSE
            MOVE av TO ev
            PERFORM WARN-ARG
        END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE oh TO R-H
    MOVE 0 TO R-I
    GOBACK.

*> walk the array av-h and the arrays nested in it, depth first, with an
*> explicit stack of (array handle, next index). An array found among its
*> own ancestors is recursive: throw Error, as PHP does.
WALK-ARRAY.
    MOVE 1 TO sp
    MOVE av-h TO stk-h(1)
    MOVE 0 TO stk-i(1)
    PERFORM UNTIL sp = 0 OR g-halt NOT = 0
        IF stk-i(sp) >= a-used(stk-h(sp))
            SUBTRACT 1 FROM sp
        ELSE
            COMPUTE slot = a-base(stk-h(sp)) + stk-i(sp)
            ADD 1 TO stk-i(sp)
            IF e-kt(slot) = 2 OR e-kt(slot) = 1
                CALL "val_deref" USING e-val(slot) ev
                IF ev-t = T-STRING
                    PERFORM ADD-NAME-EV
                ELSE IF ev-t = T-ARRAY
                    PERFORM PUSH-ARRAY
                ELSE
                    PERFORM WARN-ARG
                END-IF
                END-IF
            END-IF
        END-IF
    END-PERFORM.

*> enter the array ev-h: it must not be one of its own ancestors
PUSH-ARRAY.
    MOVE 0 TO found
    PERFORM VARYING q FROM 1 BY 1 UNTIL q > sp
        IF stk-h(q) = ev-h
            MOVE 1 TO found
        END-IF
    END-PERFORM
    IF found = 1 OR sp >= 64
        CALL "rt_throw" USING "Error\" "Recursion detected\"
        GOBACK
    END-IF
    ADD 1 TO sp
    MOVE ev-h TO stk-h(sp)
    MOVE 0 TO stk-i(sp).

*> the string in av is a variable name
ADD-NAME.
    MOVE av TO nv
    PERFORM ADD-NAME-NV.

ADD-NAME-EV.
    MOVE ev TO nv
    PERFORM ADD-NAME-NV.

*> nv is the name. "this" is not a variable to compact: it is skipped with no
*> warning, also inside a method where $this is a local
ADD-NAME-NV.
    IF nv-i = 4 AND g-heap(nv-h:4) = "this"
        CONTINUE
    ELSE
        PERFORM ADD-NAME-VAR
    END-IF.

*> look the name up and add it to the result when defined
ADD-NAME-VAR.
    MOVE nv-i TO l
    MOVE 0 TO found ix
    IF l > 0
        PERFORM VARYING v FROM 1 BY 1 UNTIL v > fn-nlocals(fx)
            COMPUTE k = fn-vars(fx) + v - 1
            IF vn-len(k) = l AND g-heap(vn-off(k):l) = g-heap(nv-h:l)
                COMPUTE ix = fr-base(f) + v - 1
                MOVE 1 TO found
                EXIT PERFORM
            END-IF
        END-PERFORM
    END-IF
    IF found = 1
        IF sk-t(ix) = T-UNDEF
            MOVE 0 TO found
        ELSE
            MOVE g-stk(ix) TO ev
            CALL "val_deref" USING ev ev
        END-IF
    ELSE
        IF fr-dyn(f) NOT = 0
            CALL "arr_norm_key" USING nv nm st
            CALL "arr_find" USING fr-dyn(f) nm dslot
            IF dslot NOT = 0
                MOVE 1 TO found
                CALL "val_deref" USING e-val(dslot) ev
            END-IF
        END-IF
    END-IF
    IF found = 1
        CALL "arr_norm_key" USING nv nm st
        CALL "arr_share" USING ev
        CALL "arr_set" USING oh nm ev
    ELSE
        MOVE SPACES TO msg
        MOVE 1 TO mp
        STRING "compact(): Undefined variable $" DELIMITED BY SIZE
            INTO msg WITH POINTER mp
        IF l > 0
            STRING g-heap(nv-h:l) DELIMITED BY SIZE
                INTO msg WITH POINTER mp
        END-IF
        SUBTRACT 1 FROM mp
        CALL "rt_warn_n" USING msg mp
    END-IF.

*> argument n (or an element of it in ev) is neither string nor array
WARN-ARG.
    CALL "val_typename" USING ev tn
    MOVE n TO ed
    MOVE SPACES TO msg
    STRING "compact(): Argument #" DELIMITED BY SIZE
        FUNCTION TRIM(ed) " must be string or array of strings, " DELIMITED BY SIZE
        tn DELIMITED BY "\"
        " given\" DELIMITED BY SIZE INTO msg
    CALL "rt_warn" USING msg.
END PROGRAM bi_compact.
