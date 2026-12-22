>>SOURCE FORMAT IS FREE
*> hrtime([as_number]): [seconds, nanoseconds], or nanoseconds as an int.
*> Read from the wall clock: GnuCOBOL has no monotonic one.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_hrtime.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 zero-n BINARY-LONG VALUE 0.
01 one-n  BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 flag  BINARY-LONG.
01 ts    BINARY-DOUBLE SIGNED.
01 nsec  BINARY-DOUBLE SIGNED.
01 total BINARY-DOUBLE SIGNED.
01 h     BINARY-LONG.
01 st    BINARY-LONG.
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
    IF flag = 1
        COMPUTE total = ts * 1000000000 + nsec
        CALL "bi_ret_int" USING BI-CALL total
    ELSE
        CALL "arr_alloc" USING h
        MOVE T-INT TO v-t
        MOVE 0 TO v-h
        MOVE ts TO v-i
        CALL "arr_append" USING h v st
        MOVE nsec TO v-i
        CALL "arr_append" USING h v st
        MOVE T-ARRAY TO R-T
        MOVE h TO R-H
        MOVE 0 TO R-I
    END-IF
    GOBACK.
END PROGRAM bi_hrtime.
