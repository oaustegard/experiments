>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strtok.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==tkc==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 zero-f BINARY-LONG VALUE 0.
*> tokenizer state, kept between calls (this program is never cancelled)
01 ts-on   BINARY-LONG VALUE 0.
01 ts-h    BINARY-LONG VALUE 0.
01 ts-len  BINARY-DOUBLE SIGNED VALUE 0.
01 ts-pos  BINARY-DOUBLE SIGNED VALUE 0.
01 skip0   BINARY-DOUBLE SIGNED.
01 tstart  BINARY-DOUBLE SIGNED.
01 tlen    BINARY-DOUBLE SIGNED.
01 tp      BINARY-DOUBLE SIGNED.
01 tj      BINARY-DOUBLE SIGNED.
01 dl      BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    IF BI-ARGC >= 2
        CALL "bi_str" USING BI-CALL one-n s
        CALL "bi_str" USING BI-CALL two-n tkc
        MOVE s-h TO ts-h
        MOVE s-i TO ts-len
        MOVE 0 TO ts-pos
        MOVE 1 TO ts-on
    ELSE
        CALL "bi_str" USING BI-CALL one-n tkc
        IF ts-on = 0
            CALL "rt_warn" USING "strtok(): Both arguments must be provided when starting tokenization\"
            IF g-halt NOT = 0 GOBACK END-IF
            CALL "bi_ret_bool" USING BI-CALL zero-f
            GOBACK
        END-IF
    END-IF
    *> skip leading delimiters
    MOVE ts-pos TO skip0
    PERFORM UNTIL ts-pos >= ts-len
        MOVE ts-pos TO tp
        PERFORM CHK-DELIM
        IF dl = 0 EXIT PERFORM END-IF
        ADD 1 TO ts-pos
    END-PERFORM
    IF ts-pos >= ts-len
        *> skipping delimiters to the end ends the state (PHP's observed
        *> behaviour); an already-exhausted string leaves it alone
        IF ts-pos > skip0 MOVE 0 TO ts-on END-IF
        CALL "bi_ret_bool" USING BI-CALL zero-f
        GOBACK
    END-IF
    MOVE ts-pos TO tstart
    *> scan the token up to the next delimiter
    PERFORM UNTIL ts-pos >= ts-len
        MOVE ts-pos TO tp
        PERFORM CHK-DELIM
        IF dl = 1 EXIT PERFORM END-IF
        ADD 1 TO ts-pos
    END-PERFORM
    COMPUTE tlen = ts-pos - tstart
    IF ts-pos < ts-len ADD 1 TO ts-pos END-IF
    *> the token is a slice of the source string in the heap
    MOVE T-STRING TO R-T
    COMPUTE R-H = ts-h + tstart
    MOVE tlen TO R-I
    GOBACK.

*> dl = 1 when the byte at tp of the source is one of the delimiters
CHK-DELIM.
    MOVE 0 TO dl
    PERFORM VARYING tj FROM 0 BY 1 UNTIL tj >= tkc-i OR dl = 1
        IF g-heap(tkc-h + tj:1) = g-heap(ts-h + tp:1)
            MOVE 1 TO dl
        END-IF
    END-PERFORM.
END PROGRAM bi_strtok.
