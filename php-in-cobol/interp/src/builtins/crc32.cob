>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_crc32.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 k     BINARY-LONG.
01 bt    BINARY-LONG.
01 crc   BINARY-DOUBLE SIGNED.
01 q     BINARY-DOUBLE SIGNED.
01 xv    BINARY-DOUBLE SIGNED.
01 xw    BINARY-DOUBLE SIGNED.
01 cr-poly BINARY-DOUBLE SIGNED VALUE 3988292384.
01 xa-grp.
   05 xa PIC X(4).
   05 xa-n REDEFINES xa BINARY-LONG UNSIGNED.
01 xb-grp.
   05 xb PIC X(4).
   05 xb-n REDEFINES xb BINARY-LONG UNSIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE 4294967295 TO crc
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > s-i
        MOVE FUNCTION ORD(g-heap(s-h + k - 1:1)) TO xv
        SUBTRACT 1 FROM xv
        MOVE crc TO xw
        PERFORM cr-xor2
        MOVE xv TO crc
        PERFORM VARYING bt FROM 1 BY 1 UNTIL bt > 8
            DIVIDE crc BY 2 GIVING q
            IF FUNCTION MOD(crc, 2) = 1
                MOVE q TO xv
                MOVE cr-poly TO xw
                PERFORM cr-xor2
                MOVE xv TO q
            END-IF
            MOVE q TO crc
        END-PERFORM
    END-PERFORM
    MOVE 4294967295 TO xw
    MOVE crc TO xv
    PERFORM cr-xor2
    MOVE xv TO crc
    CALL "bi_ret_int" USING BI-CALL crc
    GOBACK.

*> xv = xv XOR xw, both 32-bit unsigned
cr-xor2.
    MOVE xv TO xa-n
    MOVE xw TO xb-n
    CALL "CBL_XOR" USING xa xb BY VALUE 4
    MOVE xb-n TO xv.
END PROGRAM bi_crc32.
