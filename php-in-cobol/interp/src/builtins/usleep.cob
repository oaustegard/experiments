>>SOURCE FORMAT IS FREE
*> usleep(microseconds)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_usleep.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 n     BINARY-DOUBLE SIGNED.
01 ns    PIC 9(18).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL one-n n
    IF n < 0
        CALL "rt_throw" USING "ValueError\" "usleep(): Argument #1 ($microseconds) must be greater than or equal to 0\"
        GOBACK
    END-IF
    IF n > 0
        COMPUTE ns = n * 1000
        CALL "CBL_GC_NANOSLEEP" USING ns
        MOVE 0 TO RETURN-CODE
    END-IF
    GOBACK.
END PROGRAM bi_usleep.
