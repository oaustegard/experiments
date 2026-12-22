>>SOURCE FORMAT IS FREE
*> exc_trace: print the "#n ..." lines of a stack trace from the live call
*> frames (g-frame) and the builtin calls still running (g-call, kind 2),
*> innermost first, then "#n {main}". Each line ends with a newline.
IDENTIFICATION DIVISION.
PROGRAM-ID. exc_trace.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==av==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sc==.
01 k      BINARY-LONG.
01 c      BINARY-LONG.
01 num    BINARY-LONG.
01 ii     BINARY-LONG.
01 j      BINARY-LONG.
01 base   BINARY-LONG.
01 argc   BINARY-LONG.
01 vv     BINARY-LONG.
01 sl     BINARY-LONG.
01 tl     BINARY-LONG.
01 numed  PIC Z(9)9.
01 tx     PIC X(64).
01 np     BINARY-LONG.   *> declared parameters: the rest are in xh
01 xh     BINARY-LONG.   *> array of extra arguments, 0 if none
01 want   BINARY-LONG.
01 seen   BINARY-LONG.
01 found  BINARY-LONG.
01 s      BINARY-LONG.
01 slot   BINARY-LONG.
01 skip-self BINARY-LONG.
01 cls    BINARY-LONG.
LINKAGE SECTION.
01 p-mode BINARY-LONG.   *> 0: exception trace; 1: debug_print_backtrace
PROCEDURE DIVISION USING p-mode.
MAIN.
    MOVE 0 TO num
    MOVE p-mode TO skip-self
    MOVE g-ncl TO c
    PERFORM VARYING k FROM g-fp BY -1 UNTIL k < 1
        *> builtins called from frame k run above frame k
        PERFORM UNTIL c < 1
            IF cl-fp(c) < k EXIT PERFORM END-IF
            *> a builtin whose arguments are still being evaluated
            *> (cl-argc -1) is not running yet: not in the trace
            IF cl-kind(c) = 2 AND cl-argc(c) >= 0
                *> mode 1: the calling builtin itself is not shown
                IF skip-self = 1
                    MOVE 0 TO skip-self
                ELSE
                    PERFORM EMIT-BUILTIN
                END-IF
            END-IF
            SUBTRACT 1 FROM c
        END-PERFORM
        IF k >= 2
            PERFORM EMIT-FRAME
        END-IF
    END-PERFORM
    IF p-mode = 1
        GOBACK
    END-IF
    CALL "out_text" USING "#\"
    MOVE num TO vv
    PERFORM PUT-INT
    CALL "out_text" USING " {main}" & x"0A" & "\"
    GOBACK.

EMIT-FRAME.
    PERFORM EMIT-HEAD
    IF fr-flags(k) = 1
        CALL "out_text" USING "[internal function]: \"
    ELSE
        MOVE fr-line(k) TO vv
        PERFORM PUT-FILE-LINE
    END-IF
    PERFORM PUT-CLASS
    MOVE SPACES TO tx
    MOVE fn-orig(fr-func(k)) TO tx
    PERFORM PUT-NAME
    MOVE fr-base(k) TO base
    MOVE fr-argc(k) TO argc
    MOVE fn-nparams(fr-func(k)) TO np
    MOVE fr-extra(k) TO xh
    PERFORM PUT-ARGS.

*> "Class->" or "Class::" before a method
PUT-CLASS.
    MOVE fr-class(k) TO cls
    IF cls = 0 EXIT PARAGRAPH END-IF
    IF fn-cls(fr-func(k)) NOT = 0 AND uc-kind(fn-cls(fr-func(k))) NOT = CK-TRAIT
        MOVE fn-cls(fr-func(k)) TO cls
    END-IF
    CALL "out_bytes" USING uc-name(cls) uc-nlen(cls)
    IF fr-this(k) NOT = 0
        CALL "out_text" USING "->\"
    ELSE
        CALL "out_text" USING "::\"
    END-IF.

EMIT-BUILTIN.
    PERFORM EMIT-HEAD
    MOVE cl-line(c) TO vv
    IF vv = 0
        CALL "out_text" USING "[internal function]: \"
    ELSE
        PERFORM PUT-FILE-LINE
    END-IF
    MOVE SPACES TO tx
    MOVE cl-name(c) TO tx
    PERFORM PUT-NAME
    MOVE cl-base(c) TO base
    MOVE cl-argc(c) TO argc
    MOVE argc TO np
    MOVE 0 TO xh
    PERFORM PUT-ARGS.

*> "#num " and count the entry
EMIT-HEAD.
    CALL "out_text" USING "#\"
    MOVE num TO vv
    PERFORM PUT-INT
    CALL "out_text" USING " \"
    ADD 1 TO num.

*> "file(line): " for the call site in vv
PUT-FILE-LINE.
    CALL "out_bytes" USING g-filepath g-filelen
    CALL "out_text" USING "(\"
    PERFORM PUT-INT
    CALL "out_text" USING "): \".

*> the name in tx, then "(" args ")" and a newline
PUT-NAME.
    MOVE 0 TO tl
    INSPECT tx TALLYING tl FOR CHARACTERS BEFORE INITIAL SPACE
    CALL "out_bytes" USING tx tl
    CALL "out_text" USING "(\".

PUT-ARGS.
    PERFORM VARYING ii FROM 0 BY 1 UNTIL ii >= argc
        IF ii > 0
            CALL "out_text" USING ", \"
        END-IF
        IF ii < np
            COMPUTE j = base + ii
            CALL "val_deref" USING g-stk(j) av
        ELSE
            PERFORM FIND-EXTRA
        END-IF
        EVALUATE av-t
            WHEN T-STRING
                CALL "out_text" USING "'\"
                MOVE av-i TO sl
                IF sl > 15 MOVE 15 TO sl END-IF
                IF sl > 0
                    CALL "out_bytes" USING g-heap(av-h:sl) sl
                END-IF
                IF av-i > 15
                    CALL "out_text" USING "...\"
                END-IF
                CALL "out_text" USING "'\"
            WHEN T-NULL
                CALL "out_text" USING "NULL\"
            WHEN T-TRUE
                CALL "out_text" USING "true\"
            WHEN T-FALSE
                CALL "out_text" USING "false\"
            WHEN T-ARRAY
                CALL "out_text" USING "Array\"
            WHEN T-INT
            WHEN T-FLOAT
                CALL "val_str" USING av sc
                IF sc-i > 0
                    CALL "out_bytes" USING g-heap(sc-h:sc-i) sc-i
                END-IF
        END-EVALUATE
    END-PERFORM
    CALL "out_text" USING ")" & x"0A" & "\".

*> the (ii - np)th extra argument, from the array xh, into av
FIND-EXTRA.
    MOVE T-NULL TO av-t
    MOVE 0 TO av-h av-i
    COMPUTE want = ii - np
    MOVE 0 TO seen found
    IF xh > 0
        PERFORM VARYING s FROM 0 BY 1 UNTIL s >= a-used(xh) OR found = 1
            COMPUTE slot = a-base(xh) + s
            IF e-kt(slot) NOT = 0
                IF seen = want
                    CALL "val_deref" USING e-val(slot) av
                    MOVE 1 TO found
                END-IF
                ADD 1 TO seen
            END-IF
        END-PERFORM
    END-IF.

*> integer vv in decimal, no padding
PUT-INT.
    MOVE vv TO numed
    MOVE SPACES TO tx
    MOVE FUNCTION TRIM(numed) TO tx
    MOVE 0 TO tl
    INSPECT tx TALLYING tl FOR CHARACTERS BEFORE INITIAL SPACE
    CALL "out_bytes" USING tx tl.
END PROGRAM exc_trace.
