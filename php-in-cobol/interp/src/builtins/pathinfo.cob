>>SOURCE FORMAT IS FREE
*> pathinfo(path [, flags]): array with dirname, basename, extension (only
*> when the basename has a dot) and filename. With a single flag (1, 2, 4
*> or 8) it returns just that component as a string.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_pathinfo.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==dv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==bv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==xv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==fv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 ok     BINARY-LONG.
01 n      BINARY-LONG.
01 e-p    BINARY-LONG.
01 st-p   BINARY-LONG.
01 d-p    BINARY-LONG.
01 p-p    BINARY-LONG.
01 bl     BINARY-LONG.
01 stt    BINARY-LONG.
01 has-x  BINARY-LONG.
01 fl     BINARY-LONG.
01 h2     BINARY-LONG.
01 cc     PIC X.
01 lit-dot   PIC X VALUE ".".
01 lit-slash PIC X VALUE "/".
01 l1     BINARY-LONG VALUE 1.
01 kd     PIC X(7) VALUE "dirname".
01 kb     PIC X(8) VALUE "basename".
01 kx     PIC X(9) VALUE "extension".
01 kf     PIC X(8) VALUE "filename".
01 l7     BINARY-LONG VALUE 7.
01 l8     BINARY-LONG VALUE 8.
01 l9     BINARY-LONG VALUE 9.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 15 TO fl
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n fl
    END-IF
    MOVE s-i TO n
    *> strip trailing slashes
    MOVE n TO e-p
    PERFORM UNTIL e-p < 1
        MOVE g-heap(s-h + e-p - 1:1) TO cc
        IF cc NOT = "/" EXIT PERFORM END-IF
        SUBTRACT 1 FROM e-p
    END-PERFORM
    *> start of the last component (st-p = count of chars up to its slash)
    MOVE e-p TO st-p
    PERFORM UNTIL st-p < 1
        MOVE g-heap(s-h + st-p - 1:1) TO cc
        IF cc = "/" EXIT PERFORM END-IF
        SUBTRACT 1 FROM st-p
    END-PERFORM
    COMPUTE bl = e-p - st-p
    *> dirname
    IF st-p = 0
        IF e-p = 0 AND n > 0
            CALL "str_make" USING lit-slash l1 dv
        ELSE
            CALL "str_make" USING lit-dot l1 dv
        END-IF
    ELSE
        MOVE st-p TO d-p
        PERFORM UNTIL d-p < 1
            MOVE g-heap(s-h + d-p - 1:1) TO cc
            IF cc NOT = "/" EXIT PERFORM END-IF
            SUBTRACT 1 FROM d-p
        END-PERFORM
        IF d-p = 0
            CALL "str_make" USING lit-slash l1 dv
        ELSE
            MOVE T-STRING TO dv-t
            COMPUTE dv-h = s-h
            MOVE d-p TO dv-i
        END-IF
    END-IF
    *> basename
    MOVE T-STRING TO bv-t
    IF bl > 0
        COMPUTE bv-h = s-h + st-p
        MOVE bl TO bv-i
    ELSE
        MOVE g-htop TO bv-h
        MOVE 0 TO bv-i
    END-IF
    *> extension and filename: the last dot after the basename start
    MOVE e-p TO p-p
    PERFORM UNTIL p-p <= st-p
        MOVE g-heap(s-h + p-p - 1:1) TO cc
        IF cc = "." EXIT PERFORM END-IF
        SUBTRACT 1 FROM p-p
    END-PERFORM
    MOVE 0 TO has-x
    IF p-p > st-p
        MOVE 1 TO has-x
        MOVE T-STRING TO xv-t
        IF e-p - p-p > 0
            COMPUTE xv-h = s-h + p-p
            COMPUTE xv-i = e-p - p-p
        ELSE
            MOVE g-htop TO xv-h
            MOVE 0 TO xv-i
        END-IF
        MOVE T-STRING TO fv-t
        IF p-p - 1 - st-p > 0
            COMPUTE fv-h = s-h + st-p
            COMPUTE fv-i = p-p - 1 - st-p
        ELSE
            MOVE g-htop TO fv-h
            MOVE 0 TO fv-i
        END-IF
    ELSE
        MOVE bv TO fv
    END-IF
    *> single component requested
    IF fl NOT = 15
        IF fl = 1
            MOVE dv-t TO R-T
            MOVE dv-h TO R-H
            MOVE dv-i TO R-I
        END-IF
        IF fl = 2
            MOVE bv-t TO R-T
            MOVE bv-h TO R-H
            MOVE bv-i TO R-I
        END-IF
        IF fl = 4
            IF has-x = 1
                MOVE xv-t TO R-T
                MOVE xv-h TO R-H
                MOVE xv-i TO R-I
            ELSE
                MOVE T-STRING TO R-T
                MOVE g-htop TO R-H
                MOVE 0 TO R-I
            END-IF
        END-IF
        IF fl = 8
            MOVE fv-t TO R-T
            MOVE fv-h TO R-H
            MOVE fv-i TO R-I
        END-IF
        GOBACK
    END-IF
    *> the array
    CALL "arr_alloc" USING h2
    CALL "str_make" USING kd l7 kc
    CALL "arr_norm_key" USING kc nk stt
    CALL "arr_share" USING dv
    CALL "arr_set" USING h2 nk dv
    CALL "str_make" USING kb l8 kc
    CALL "arr_norm_key" USING kc nk stt
    CALL "arr_share" USING bv
    CALL "arr_set" USING h2 nk bv
    IF has-x = 1
        CALL "str_make" USING kx l9 kc
        CALL "arr_norm_key" USING kc nk stt
        CALL "arr_share" USING xv
        CALL "arr_set" USING h2 nk xv
    END-IF
    CALL "str_make" USING kf l8 kc
    CALL "arr_norm_key" USING kc nk stt
    CALL "arr_share" USING fv
    CALL "arr_set" USING h2 nk fv
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    GOBACK.
END PROGRAM bi_pathinfo.
