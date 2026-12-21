>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_putenv.
*> putenv("NAME=value") sets a variable, putenv("NAME=") sets it empty,
*> putenv("NAME") removes it (see envtab in getenv.cob). An empty or "=..."
*> assignment is a ValueError.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n   BINARY-LONG VALUE 1.
01 tru     BINARY-LONG VALUE 1.
01 sp      PIC X VALUE SPACE.
01 ok      BINARY-LONG.
01 pe-eq   BINARY-LONG.
01 pe-k    BINARY-LONG.
01 pe-cc   PIC X.
01 pe-nl   BINARY-DOUBLE SIGNED.
01 pe-vl   BINARY-DOUBLE SIGNED.
01 pe-op   BINARY-LONG.
01 pe-rc   BINARY-LONG.
01 pe-nbuf PIC X(4096).
01 pe-vbuf PIC X(4096).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    *> position of the first '=' (0 if none)
    MOVE 0 TO pe-eq
    PERFORM VARYING pe-k FROM 1 BY 1 UNTIL pe-k > s-i OR pe-eq > 0
        MOVE g-heap(s-h + pe-k - 1:1) TO pe-cc
        IF pe-cc = "=" MOVE pe-k TO pe-eq END-IF
    END-PERFORM
    IF s-i = 0 OR pe-eq = 1 OR s-i >= 4094
        CALL "rt_throw" USING "ValueError\" "putenv(): Argument #1 ($assignment) must have a valid syntax\"
        GOBACK
    END-IF
    IF pe-eq = 0
        MOVE s-i TO pe-nl
    ELSE
        COMPUTE pe-nl = pe-eq - 1
        COMPUTE pe-vl = s-i - pe-eq
    END-IF
    MOVE g-heap(s-h:pe-nl) TO pe-nbuf(1:pe-nl)
    IF pe-eq = 0
        *> no '=': remove the variable
        MOVE 1 TO pe-op
        CALL "envtab" USING pe-op pe-nbuf pe-nl pe-rc
    ELSE
        IF pe-vl > 0
            MOVE g-heap(s-h + pe-eq:pe-vl) TO pe-vbuf(1:pe-vl)
        END-IF
        DISPLAY pe-nbuf(1:pe-nl) UPON ENVIRONMENT-NAME
        IF pe-vl > 0
            DISPLAY pe-vbuf(1:pe-vl) UPON ENVIRONMENT-VALUE
        ELSE
            DISPLAY sp UPON ENVIRONMENT-VALUE
        END-IF
        MOVE 2 TO pe-op
        CALL "envtab" USING pe-op pe-nbuf pe-nl pe-rc
    END-IF
    CALL "bi_ret_bool" USING BI-CALL tru
    GOBACK.
END PROGRAM bi_putenv.
