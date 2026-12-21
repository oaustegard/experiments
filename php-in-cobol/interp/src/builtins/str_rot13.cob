>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_rot13.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok     BINARY-LONG.
01 src-b  BINARY-LONG.
01 src-n  BINARY-LONG.
01 o      BINARY-LONG.
01 lower-set PIC X(26) VALUE "abcdefghijklmnopqrstuvwxyz".
01 lower-rot PIC X(26) VALUE "nopqrstuvwxyzabcdefghijklm".
01 upper-set PIC X(26) VALUE "ABCDEFGHIJKLMNOPQRSTUVWXYZ".
01 upper-rot PIC X(26) VALUE "NOPQRSTUVWXYZABCDEFGHIJKLM".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-h TO src-b
    MOVE s-i TO src-n
    MOVE g-htop TO o
    IF src-n > 0
        MOVE g-heap(src-b:src-n) TO g-heap(g-htop:src-n)
        ADD src-n TO g-htop
        INSPECT g-heap(o:src-n) CONVERTING lower-set TO lower-rot
        INSPECT g-heap(o:src-n) CONVERTING upper-set TO upper-rot
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE src-n TO R-I
    GOBACK.
END PROGRAM bi_str_rot13.
