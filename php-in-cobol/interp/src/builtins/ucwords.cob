>>SOURCE FORMAT IS FREE
*> ucwords(string, delimiters = " \t\r\n\f\v"): uppercase the first byte
*> and each byte that follows a delimiter. The delimiter list is a charmask:
*> "a..e" stands for the range a to e.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ucwords.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==d==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 up-flag PIC X.
01 l     BINARY-LONG.
01 dl    BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 k     BINARY-LONG.
01 o     BINARY-LONG.
01 mk    PIC X(256).
01 b     PIC X.
01 bn    REDEFINES b BINARY-CHAR UNSIGNED.
01 pb    PIC X.
01 pn    REDEFINES pb BINARY-CHAR UNSIGNED.
01 cb    PIC X.
01 cn    REDEFINES cb BINARY-CHAR UNSIGNED.
01 eb    PIC X.
01 en    REDEFINES eb BINARY-CHAR UNSIGNED.
01 lo-c    BINARY-LONG.
01 hi-c    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    MOVE g-htop TO o
    IF l > 0
        MOVE g-heap(s-h:l) TO g-heap(o:l)
        ADD l TO g-htop
    END-IF

    *> build the delimiter mask: mk(code + 1) = 'Y' for each delimiter byte
    MOVE ALL "N" TO mk
    IF BI-ARGC >= 2
        CALL "bi_str" USING BI-CALL two-n d
        MOVE d-i TO dl
        MOVE 1 TO j
        PERFORM UNTIL j > dl
            MOVE g-heap(d-h + j - 1:1) TO cb
            IF j + 3 <= dl AND g-heap(d-h + j:2) = ".."
                MOVE g-heap(d-h + j + 2:1) TO eb
                MOVE cn TO lo-c
                MOVE en TO hi-c
                PERFORM VARYING k FROM lo-c BY 1 UNTIL k > hi-c
                    MOVE "Y" TO mk(k + 1:1)
                END-PERFORM
                ADD 4 TO j
            ELSE
                MOVE "Y" TO mk(cn + 1:1)
                ADD 1 TO j
            END-IF
        END-PERFORM
    ELSE
        MOVE X"20" TO cb
        MOVE "Y" TO mk(cn + 1:1)
        MOVE X"09" TO cb
        MOVE "Y" TO mk(cn + 1:1)
        MOVE X"0D" TO cb
        MOVE "Y" TO mk(cn + 1:1)
        MOVE X"0A" TO cb
        MOVE "Y" TO mk(cn + 1:1)
        MOVE X"0B" TO cb
        MOVE "Y" TO mk(cn + 1:1)
        MOVE X"0C" TO cb
        MOVE "Y" TO mk(cn + 1:1)
    END-IF

    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= l
        MOVE g-heap(o + i:1) TO b
        MOVE "N" TO up-flag
        IF i = 0
            MOVE "Y" TO up-flag
        ELSE
            MOVE g-heap(o + i - 1:1) TO pb
            IF mk(pn + 1:1) = "Y" MOVE "Y" TO up-flag END-IF
        END-IF
        IF up-flag = "Y" AND bn >= 97 AND bn <= 122
            SUBTRACT 32 FROM bn
            MOVE b TO g-heap(o + i:1)
        END-IF
    END-PERFORM

    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE l TO R-I
    GOBACK.
END PROGRAM bi_ucwords.
