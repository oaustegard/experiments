>>SOURCE FORMAT IS FREE
*> rand([min, max]): the same generator; a reversed range is allowed
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_rand.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 0.
01 max-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.

01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 nxt   BINARY-LONG VALUE 2.
01 lo    BINARY-DOUBLE SIGNED.
01 hi    BINARY-DOUBLE SIGNED.
01 x     BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF

    IF BI-ARGC = 0
        CALL "mt_engine" USING nxt x
        DIVIDE x BY 2 GIVING x
    ELSE
        IF BI-ARGC = 1
            CALL "rt_throw" USING "ArgumentCountError\" "rand() expects exactly 2 arguments, 1 given\"
            GOBACK
        END-IF
        CALL "bi_int" USING BI-CALL one-n lo
        CALL "bi_int" USING BI-CALL two-n hi
        IF hi < lo
            CALL "mt_range" USING hi lo x
        ELSE
            CALL "mt_range" USING lo hi x
        END-IF
    END-IF
    CALL "bi_ret_int" USING BI-CALL x
    GOBACK.
END PROGRAM bi_rand.
