>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strripos.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nd==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 st    BINARY-DOUBLE SIGNED.
01 l     BINARY-LONG.
01 m     BINARY-LONG.
01 lo    BINARY-LONG.
01 hi    BINARY-LONG.
01 i     BINARY-LONG.
01 k     BINARY-LONG.
01 hs    BINARY-DOUBLE SIGNED.
01 hn    BINARY-DOUBLE SIGNED.
COPY "cell.cpy" REPLACING ==:X:== BY ==oc==.
01 ub    BINARY-DOUBLE UNSIGNED.
01 fs    BINARY-LONG.
01 fe    BINARY-LONG.
01 fm    BINARY-DOUBLE UNSIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n nd
    MOVE 0 TO st
    IF BI-ARGC = 3
        *> a float outside the int range cannot be an int argument
        CALL "bi_arg" USING BI-CALL three-n oc
        IF oc-t = T-FLOAT
            IF oc-i < 0
                COMPUTE ub = oc-i + 18446744073709551616
            ELSE
                MOVE oc-i TO ub
            END-IF
            CALL "fp_unpack" USING ub fs fe fm
            IF fe >= 1086
                CALL "rt_throw" USING "TypeError\"
                    "strripos(): Argument #3 ($offset) must be of type int, float given\"
                GOBACK
            END-IF
        END-IF
        CALL "bi_int" USING BI-CALL three-n st
    END-IF
    MOVE s-i TO l
    MOVE nd-i TO m
    IF st > l OR st < 0 - l
        CALL "rt_throw" USING "ValueError\"
            "strripos(): Argument #3 ($offset) must be contained in argument #1 ($haystack)\"
        GOBACK
    END-IF
    *> lowercase copies of both strings, appended to the heap
    MOVE g-htop TO hs
    PERFORM VARYING k FROM 0 BY 1 UNTIL k >= l
        MOVE FUNCTION LOWER-CASE(g-heap(s-h + k:1)) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE g-htop TO hn
    PERFORM VARYING k FROM 0 BY 1 UNTIL k >= m
        MOVE FUNCTION LOWER-CASE(g-heap(nd-h + k:1)) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    *> the match must start within [lo, hi]; a negative offset limits its end
    MOVE 0 TO lo
    IF st >= 0
        MOVE st TO lo
        COMPUTE hi = l - m
    ELSE
        IF 0 - st < m
            COMPUTE hi = l - m
        ELSE
            COMPUTE hi = l + st
        END-IF
    END-IF
    IF hi > l - m COMPUTE hi = l - m END-IF
    IF hi < lo
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    MOVE hi TO i
    PERFORM UNTIL i < lo
        IF m = 0
            CALL "bi_ret_len" USING BI-CALL i
            GOBACK
        END-IF
        IF g-heap(hs + i:m) = g-heap(hn:m)
            CALL "bi_ret_len" USING BI-CALL i
            GOBACK
        END-IF
        SUBTRACT 1 FROM i
    END-PERFORM
    CALL "bi_ret_bool" USING BI-CALL zero-n
    GOBACK.
END PROGRAM bi_strripos.
