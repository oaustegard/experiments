>>SOURCE FORMAT IS FREE
*> str_pad(string, length, pad_string = " ", pad_type = 1): pads string to
*> length bytes. pad_type 0 = left, 1 = right, 2 = both (STR_PAD_*). The pad
*> string repeats from its first byte on each side. A string already at least
*> length long is returned unchanged; an empty pad string or a bad pad_type
*> throws ValueError (checked after the length test, as PHP does).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_pad.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==pd==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 ok      BINARY-LONG.
01 padc    PIC X VALUE SPACE.
01 tlen    BINARY-DOUBLE SIGNED.
01 ptype   BINARY-DOUBLE SIGNED.
01 slen    BINARY-DOUBLE SIGNED.
01 plen    BINARY-DOUBLE SIGNED.
01 npad    BINARY-DOUBLE SIGNED.
01 lft     BINARY-DOUBLE SIGNED.
01 rgt     BINARY-DOUBLE SIGNED.
01 k       BINARY-DOUBLE SIGNED.
01 j       BINARY-DOUBLE SIGNED.
01 o       BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n four-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_int" USING BI-CALL two-n tlen
    MOVE s-i TO slen
    IF tlen <= slen
        MOVE T-STRING TO R-T
        MOVE s-h TO R-H
        MOVE s-i TO R-I
        GOBACK
    END-IF
    IF BI-ARGC >= 3
        CALL "bi_str" USING BI-CALL three-n pd
    ELSE
        CALL "str_make" USING padc one-n pd
    END-IF
    MOVE pd-i TO plen
    IF plen = 0
        CALL "rt_throw" USING "ValueError\" "str_pad(): Argument #3 ($pad_string) must be a non-empty string\"
        GOBACK
    END-IF
    MOVE 1 TO ptype
    IF BI-ARGC >= 4
        CALL "bi_int" USING BI-CALL four-n ptype
    END-IF
    IF ptype < 0 OR ptype > 2
        CALL "rt_throw" USING "ValueError\" "str_pad(): Argument #4 ($pad_type) must be STR_PAD_LEFT, STR_PAD_RIGHT, or STR_PAD_BOTH\"
        GOBACK
    END-IF
    COMPUTE npad = tlen - slen
    EVALUATE ptype
        WHEN 0
            MOVE npad TO lft
            MOVE 0 TO rgt
        WHEN 1
            MOVE 0 TO lft
            MOVE npad TO rgt
        WHEN OTHER
            DIVIDE npad BY 2 GIVING lft
            COMPUTE rgt = npad - lft
    END-EVALUATE
    MOVE g-htop TO o
    MOVE 0 TO j
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > lft
        MOVE g-heap(pd-h + j:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
        ADD 1 TO j
        IF j >= plen MOVE 0 TO j END-IF
    END-PERFORM
    PERFORM VARYING k FROM 0 BY 1 UNTIL k >= slen
        MOVE g-heap(s-h + k:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE 0 TO j
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > rgt
        MOVE g-heap(pd-h + j:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
        ADD 1 TO j
        IF j >= plen MOVE 0 TO j END-IF
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE tlen TO R-I
    GOBACK.
END PROGRAM bi_str_pad.
