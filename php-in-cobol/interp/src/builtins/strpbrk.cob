>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strpbrk.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cs==.
01 two-n BINARY-LONG VALUE 2.
01 one-n BINARY-LONG VALUE 1.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 l     BINARY-DOUBLE SIGNED.
01 i     BINARY-DOUBLE SIGNED.
01 j     BINARY-DOUBLE SIGNED.
01 p     BINARY-DOUBLE SIGNED.
01 fnd   BINARY-LONG.
01 sp-ch PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n cs
    IF cs-i = 0
        CALL "rt_throw" USING "ValueError\" "strpbrk(): Argument #2 ($characters) must be a non-empty string\"
        GOBACK
    END-IF
    MOVE s-i TO l
    MOVE 0 TO fnd
    MOVE 0 TO p
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= l OR fnd = 1
        MOVE g-heap(s-h + i:1) TO sp-ch
        PERFORM VARYING j FROM 0 BY 1 UNTIL j >= cs-i OR fnd = 1
            IF g-heap(cs-h + j:1) = sp-ch
                MOVE 1 TO fnd
                MOVE i TO p
            END-IF
        END-PERFORM
    END-PERFORM
    IF fnd = 0
        CALL "bi_ret_bool" USING BI-CALL zero-n
        GOBACK
    END-IF
    MOVE T-STRING TO R-T
    COMPUTE R-H = s-h + p
    COMPUTE R-I = l - p
    GOBACK.
END PROGRAM bi_strpbrk.
