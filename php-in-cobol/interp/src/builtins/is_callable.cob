>>SOURCE FORMAT IS FREE
*> is_callable(value, syntax_only = false, &callable_name)
*> string: a function name (user or built-in); syntax_only accepts any string.
*> array [object, method]: the object's class has the method.
*> Closures are callable. The name out-parameter is the callable's name.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_is_callable IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sy==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok     BINARY-LONG.
01 syn    BINARY-LONG.
01 flag   BINARY-LONG.
01 l      BINARY-LONG.
01 i      BINARY-LONG.
01 ai     BINARY-LONG.
01 bxn    BINARY-LONG.
01 h      BINARY-LONG.
01 slot   BINARY-LONG.
01 found  BINARY-LONG.
01 mfx    BINARY-LONG.
01 nmx    PIC X(64).
01 lnm    PIC X(48).
01 w-prog PIC X(72).
01 pp     USAGE PROGRAM-POINTER.
01 meth-v.
   05 meth-t BINARY-LONG.
   05 meth-h BINARY-LONG.
   05 meth-i BINARY-DOUBLE SIGNED.
01 obj-v.
   05 obj-t BINARY-LONG.
   05 obj-h BINARY-LONG.
   05 obj-i BINARY-DOUBLE SIGNED.
01 buf    PIC X(128).
01 blen   BINARY-LONG.
01 cp     BINARY-LONG.
01 kk     BINARY-LONG.
01 clen   BINARY-LONG.
01 mlen   BINARY-LONG.
01 moff   BINARY-LONG.
01 cls    BINARY-LONG.
01 mm     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 4 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    MOVE 0 TO syn
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n sy
        CALL "val_bool" USING sy syn
    END-IF
    MOVE 0 TO flag
    MOVE SPACES TO buf
    MOVE 0 TO blen
    MOVE T-NULL TO nm-t
    MOVE 0 TO nm-h nm-i
    EVALUATE TRUE
        WHEN v-t = T-STRING
            MOVE v TO nm
            IF syn = 1
                MOVE 1 TO flag
            ELSE
                PERFORM FIND-COLONS
                IF cp > 0
                    PERFORM CHECK-STATIC-METHOD
                ELSE
                    PERFORM CHECK-STRING-NAME
                END-IF
            END-IF
        WHEN v-t = T-CLOSURE
            MOVE 1 TO flag
        WHEN v-t = T-ARRAY
            PERFORM CHECK-ARRAY
        WHEN OTHER
            CONTINUE
    END-EVALUATE
    *> the by-reference third argument receives the callable's name
    IF BI-ARGC >= 3
        COMPUTE ai = BI-BASE + 2
        IF sk-t(ai) = T-REF
            MOVE sk-h(ai) TO bxn
            MOVE nm TO g-box(bxn)
        END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.

*> a string callable: a user or built-in function (not a language construct)
CHECK-STRING-NAME.
    MOVE 0 TO l
    IF v-i > 0 AND v-i <= 64
        MOVE v-i TO l
        MOVE SPACES TO nmx
        MOVE FUNCTION LOWER-CASE(g-heap(v-h:l)) TO nmx
        IF nmx(1:1) = "\" MOVE nmx(2:63) TO nmx END-IF
        *> a name that is only a leading backslash is no function
        IF nmx = SPACES EXIT PARAGRAPH END-IF
        PERFORM VARYING i FROM 2 BY 1 UNTIL i > g-nfunc
            IF fn-name(i) = nmx MOVE 1 TO flag END-IF
        END-PERFORM
        IF flag = 0
            MOVE SPACES TO w-prog
            STRING "bi_" DELIMITED BY SIZE nmx DELIMITED BY SPACE INTO w-prog
            SET pp TO ENTRY w-prog
            IF pp NOT = NULL MOVE 1 TO flag END-IF
        END-IF
    END-IF.

*> cp = 1-based position of the first "::" in the string, 0 if none
FIND-COLONS.
    MOVE 0 TO cp
    PERFORM VARYING kk FROM 1 BY 1 UNTIL kk >= v-i OR cp > 0
        IF g-heap(v-h + kk - 1 : 1) = ":" AND g-heap(v-h + kk : 1) = ":"
            MOVE kk TO cp
        END-IF
    END-PERFORM.

*> "Class::method": the class exists and has the method, visible from here
*> (same rule as vm_callable for the array form)
CHECK-STATIC-METHOD.
    COMPUTE clen = cp - 1
    COMPUTE mlen = v-i - cp - 1
    COMPUTE moff = v-h + cp + 1
    IF clen > 0 AND mlen > 0
        CALL "cls_findk" USING v-h clen cls
        IF cls NOT = 0
            CALL "cls_meth" USING cls moff mlen mm
            IF mm = 0
                IF uc-scall(cls) NOT = 0 MOVE 1 TO flag END-IF
            ELSE
                IF FUNCTION MOD(mm-flags(mm), 2) = 1
                   OR fr-class(g-fp) = mm-cls(mm)
                    MOVE 1 TO flag
                END-IF
            END-IF
        END-IF
    END-IF.

*> [object or class, method]: the method exists
CHECK-ARRAY.
    CALL "vm_callable" USING v flag nm.

END PROGRAM bi_is_callable.
