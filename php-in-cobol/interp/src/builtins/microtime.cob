>>SOURCE FORMAT IS FREE
*> microtime([as_float]): "0.uuuuuu00 seconds", or a float
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_microtime.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 zero-n BINARY-LONG VALUE 0.
01 one-n  BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 flag  BINARY-LONG.
01 ts    BINARY-DOUBLE SIGNED.
01 nsec  BINARY-DOUBLE SIGNED.
01 usec  PIC 9(6).
01 ed    PIC Z(17)9.
01 txt   PIC X(48).
01 l     BINARY-LONG.
01 bits  BINARY-DOUBLE UNSIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL zero-n one-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO flag
    IF BI-ARGC = 1
        CALL "bi_arg" USING BI-CALL one-n a
        CALL "val_bool" USING a flag
    END-IF
    CALL "clock_now" USING ts nsec
    COMPUTE usec = nsec / 1000
    MOVE ts TO ed
    MOVE SPACES TO txt
    IF flag = 1
        STRING FUNCTION TRIM(ed) "." usec DELIMITED BY SIZE INTO txt
    ELSE
        STRING "0." usec "00 " FUNCTION TRIM(ed) DELIMITED BY SIZE INTO txt
    END-IF
    COMPUTE l = FUNCTION LENGTH(FUNCTION TRIM(txt TRAILING))
    IF flag = 1
        CALL "fp_parse" USING txt l bits
        CALL "bi_ret_float" USING BI-CALL bits
    ELSE
        CALL "str_make" USING txt l BI-RESULT
    END-IF
    GOBACK.
END PROGRAM bi_microtime.
