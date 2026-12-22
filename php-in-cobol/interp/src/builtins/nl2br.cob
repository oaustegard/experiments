>>SOURCE FORMAT IS FREE
*> nl2br(string [, use_xhtml = true])
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_nl2br.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 xh   BINARY-LONG.
01 o    BINARY-LONG.
01 i    BINARY-LONG.
01 l    BINARY-LONG.
01 tl   BINARY-LONG.
01 tag  PIC X(6).
01 zc   PIC X.
01 zd   PIC X.

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 1 TO xh
    IF BI-ARGC = 2
        CALL "bi_arg" USING BI-CALL two-n a
        CALL "val_bool" USING a xh
    END-IF
    IF xh = 1
        MOVE "<br />" TO tag
        MOVE 6 TO tl
    ELSE
        MOVE "<br>" TO tag
        MOVE 4 TO tl
    END-IF
    MOVE g-htop TO o
    MOVE s-i TO l
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= l
        MOVE g-heap(s-h + i:1) TO zc
        IF zc = x"0A" OR zc = x"0D"
            MOVE tag(1:tl) TO g-heap(g-htop:tl)
            ADD tl TO g-htop
            MOVE zc TO g-heap(g-htop:1)
            ADD 1 TO g-htop
            *> a \r\n or \n\r pair gets one break
            IF i + 1 < l
                MOVE g-heap(s-h + i + 1:1) TO zd
                IF (zd = x"0A" OR zd = x"0D") AND zd NOT = zc
                    MOVE zd TO g-heap(g-htop:1)
                    ADD 1 TO g-htop
                    ADD 1 TO i
                END-IF
            END-IF
        ELSE
            MOVE zc TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-IF
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_nl2br.
