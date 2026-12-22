>>SOURCE FORMAT IS FREE
*> dirname(path [, levels]): the parent directory, levels times. Each level
*> is zend_dirname: strip trailing slashes, strip the last component, strip
*> the slashes before it. A result is a prefix of the input (same heap
*> bytes), or a new "/" or "." (str_make). levels < 1 is a ValueError.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_dirname.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==tm==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 ok      BINARY-LONG.
01 lv      BINARY-DOUBLE SIGNED.
01 cur-h   BINARY-LONG.
01 cur-n   BINARY-LONG.
01 prev-n  BINARY-LONG.
01 zd-end     BINARY-LONG.
01 done    BINARY-LONG.
01 cc      PIC X.
01 lit-slash PIC X VALUE "/".
01 lit-dot   PIC X VALUE ".".
01 l1      BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 1 TO lv
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n lv
        IF lv < 1
            CALL "rt_throw" USING "ValueError\"
                "dirname(): Argument #2 ($levels) must be greater than or equal to 1\"
            GOBACK
        END-IF
    END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-h TO cur-h
    MOVE s-i TO cur-n
    MOVE 0 TO done
    PERFORM UNTIL done = 1
        MOVE cur-n TO prev-n
        PERFORM ONE-LEVEL
        SUBTRACT 1 FROM lv
        *> do { } while (shorter and --levels): stop when it did not shrink
        IF cur-n >= prev-n OR lv < 1
            MOVE 1 TO done
        END-IF
    END-PERFORM
    IF cur-n > 0
        MOVE T-STRING TO R-T
        MOVE cur-h TO R-H
        MOVE cur-n TO R-I
    ELSE
        MOVE T-STRING TO R-T
        MOVE g-htop TO R-H
        MOVE 0 TO R-I
    END-IF
    GOBACK.

*> one zend_dirname step on the current string (cur-h, cur-n)
ONE-LEVEL.
    IF cur-n = 0 EXIT PARAGRAPH END-IF
    MOVE cur-n TO zd-end
    *> strip trailing slashes
    PERFORM UNTIL zd-end < 1
        MOVE g-heap(cur-h + zd-end - 1:1) TO cc
        IF cc NOT = "/" EXIT PERFORM END-IF
        SUBTRACT 1 FROM zd-end
    END-PERFORM
    IF zd-end < 1
        PERFORM SET-SLASH
        EXIT PARAGRAPH
    END-IF
    *> strip the last component
    PERFORM UNTIL zd-end < 1
        MOVE g-heap(cur-h + zd-end - 1:1) TO cc
        IF cc = "/" EXIT PERFORM END-IF
        SUBTRACT 1 FROM zd-end
    END-PERFORM
    IF zd-end < 1
        CALL "str_make" USING lit-dot l1 tm
        MOVE tm-h TO cur-h
        MOVE tm-i TO cur-n
        EXIT PARAGRAPH
    END-IF
    *> strip the slashes before it
    PERFORM UNTIL zd-end < 1
        MOVE g-heap(cur-h + zd-end - 1:1) TO cc
        IF cc NOT = "/" EXIT PERFORM END-IF
        SUBTRACT 1 FROM zd-end
    END-PERFORM
    IF zd-end < 1
        PERFORM SET-SLASH
        EXIT PARAGRAPH
    END-IF
    MOVE zd-end TO cur-n
    EXIT PARAGRAPH.

SET-SLASH.
    CALL "str_make" USING lit-slash l1 tm
    MOVE tm-h TO cur-h
    MOVE tm-i TO cur-n.

END PROGRAM bi_dirname.
