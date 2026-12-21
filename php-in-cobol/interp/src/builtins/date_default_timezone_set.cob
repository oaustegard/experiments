>>SOURCE FORMAT IS FREE
*> date_default_timezone_set(zone): remember the zone name. There is no zone
*> database, so a name of the right shape (letters, digits, "/", "_", "-",
*> "+", up to 64 bytes) is accepted without a lookup; other names return false.
*> Date and time values that depend on the zone are refused unless the zone
*> is UTC or GMT (see datetime.cob).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_date_default_timezone_set.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 k     BINARY-LONG.
01 zc    PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 1 TO ok
    IF s-i < 1 OR s-i > 64
        MOVE 0 TO ok
    END-IF
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > s-i OR ok = 0
        MOVE g-heap(s-h + k - 1:1) TO zc
        IF NOT ((zc >= "A" AND zc <= "Z") OR (zc >= "a" AND zc <= "z")
                OR (zc >= "0" AND zc <= "9")
                OR zc = "/" OR zc = "_" OR zc = "-" OR zc = "+")
            MOVE 0 TO ok
        END-IF
    END-PERFORM
    IF ok = 1
        MOVE s-i TO g-tz-len
        MOVE g-heap(s-h:s-i) TO g-tz(1:s-i)
    END-IF
    CALL "bi_ret_bool" USING BI-CALL ok
    GOBACK.
END PROGRAM bi_date_default_timezone_set.
