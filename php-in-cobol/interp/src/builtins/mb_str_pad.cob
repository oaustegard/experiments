>>SOURCE FORMAT IS FREE
*> mb_str_pad(string, length [, pad_string, pad_type, encoding])
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_mb_str_pad.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 2.
01 max-n BINARY-LONG VALUE 5.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 enc-n BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==t==.
01 ln  BINARY-DOUBLE SIGNED.
01 kind BINARY-DOUBLE SIGNED.
01 n   BINARY-DOUBLE SIGNED.
01 pn  BINARY-DOUBLE SIGNED.
01 need BINARY-DOUBLE SIGNED.
01 left-n BINARY-DOUBLE SIGNED.
01 right-n BINARY-DOUBLE SIGNED.
01 want BINARY-DOUBLE SIGNED.
01 o   BINARY-LONG.
01 l   BINARY-LONG.
01 space-c PIC X VALUE " ".

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    IF BI-ARGC >= 5
        MOVE 5 TO enc-n
        CALL "mb_enc" USING BI-CALL enc-n ok
        IF ok = 0 GOBACK END-IF
    END-IF
    CALL "bi_int" USING BI-CALL two-n ln
    MOVE T-STRING TO t-t
    IF BI-ARGC >= 3
        CALL "bi_str" USING BI-CALL three-n t
    ELSE
        CALL "str_make" USING space-c one-n t
    END-IF
    MOVE 1 TO kind
    IF BI-ARGC >= 4
        CALL "bi_int" USING BI-CALL four-n kind
    END-IF
    IF t-i = 0
        CALL "rt_throw" USING "ValueError\" "mb_str_pad(): Argument #3 ($pad_string) must be a non-empty string\"
        GOBACK
    END-IF
    IF kind < 0 OR kind > 2
        CALL "rt_throw" USING "ValueError\" "mb_str_pad(): Argument #4 ($pad_type) must be STR_PAD_LEFT, STR_PAD_RIGHT, or STR_PAD_BOTH\"
        GOBACK
    END-IF
    CALL "mb_len" USING s n
    CALL "mb_len" USING t pn
    COMPUTE need = ln - n
    IF need < 0 MOVE 0 TO need END-IF
    IF need > 50000000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        GOBACK
    END-IF
    EVALUATE kind
        WHEN 0 MOVE need TO left-n MOVE 0 TO right-n
        WHEN 1 MOVE need TO right-n MOVE 0 TO left-n
        WHEN OTHER
            DIVIDE need BY 2 GIVING left-n
            COMPUTE right-n = need - left-n
    END-EVALUATE
    MOVE g-htop TO o
    MOVE left-n TO want
    PERFORM PUT-PAD
    IF s-i > 0
        MOVE g-heap(s-h:s-i) TO g-heap(g-htop:s-i)
        ADD s-i TO g-htop
    END-IF
    MOVE right-n TO want
    PERFORM PUT-PAD
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.

PUT-PAD.
    PERFORM UNTIL want <= 0
        IF want >= pn
            MOVE g-heap(t-h:t-i) TO g-heap(g-htop:t-i)
            ADD t-i TO g-htop
        ELSE
            CALL "mb_off" USING t want l
            MOVE g-heap(t-h:l) TO g-heap(g-htop:l)
            ADD l TO g-htop
        END-IF
        SUBTRACT pn FROM want
    END-PERFORM.
END PROGRAM bi_mb_str_pad.
