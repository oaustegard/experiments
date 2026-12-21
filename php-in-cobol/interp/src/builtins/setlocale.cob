>>SOURCE FORMAT IS FREE
*> setlocale(category, locale): only the "C" locale exists here.
*> A query (null or "0") and "C"/"POSIX"/"" return "C"; any other locale is false.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_setlocale.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==loc==.
01 two-n  BINARY-LONG VALUE 2.
01 one-n  BINARY-LONG VALUE 1.
01 ok     BINARY-LONG.
01 okc    BINARY-LONG.
01 ok-loc BINARY-LONG.
01 c-ch   PIC X VALUE "C".
01 c-str  PIC X(5) VALUE "POSIX".
01 o      BINARY-LONG.
01 n      BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL one-n n
    MOVE 0 TO ok-loc
    CALL "bi_arg" USING BI-CALL two-n loc
    IF loc-t = T-NULL
        MOVE 1 TO ok-loc
    ELSE
        CALL "bi_str" USING BI-CALL two-n loc
        IF loc-i = 0
            MOVE 1 TO ok-loc
        ELSE
            IF loc-i = 1
                IF g-heap(loc-h:1) = c-ch
                    MOVE 1 TO ok-loc
                END-IF
            END-IF
            IF loc-i = 5
                IF g-heap(loc-h:5) = c-str
                    MOVE 1 TO ok-loc
                END-IF
            END-IF
        END-IF
    END-IF
    IF ok-loc = 1
        MOVE g-htop TO o
        MOVE c-ch TO g-heap(g-htop:1)
        ADD 1 TO g-htop
        MOVE T-STRING TO R-T
        MOVE o TO R-H
        MOVE 1 TO R-I
    ELSE
        MOVE 0 TO okc
        CALL "bi_ret_bool" USING BI-CALL okc
    END-IF
    GOBACK.
END PROGRAM bi_setlocale.
