>>SOURCE FORMAT IS FREE
*> register_shutdown_function(callable, args...): remember the callable and
*> its arguments; shutdown_run calls them when the script has ended.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_register_shutdown_function.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "shutdown.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==av==.
01 one-n  BINARY-LONG VALUE 1.
01 two-n  BINARY-LONG VALUE 2.
01 max-n  BINARY-LONG VALUE 1024.
01 ok     BINARY-LONG.
01 k      BINARY-LONG.
01 base   BINARY-LONG.
01 nargs  BINARY-LONG.
01 slot   BINARY-LONG.
01 idx    BINARY-LONG.
01 any-n  BINARY-LONG VALUE -1.
01 cbn-nm PIC X(32).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n any-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n f
    MOVE "register_shutdown_function" TO cbn-nm
    CALL "cb_check_callable" USING f cbn-nm one-n ok 0
    IF ok = 0 GOBACK END-IF
    COMPUTE nargs = BI-ARGC - 1
    IF nargs > 16
        CALL "unsupported" USING "more than 16 shutdown function arguments\"
        GOBACK
    END-IF
    IF g-nshut >= max-n
        CALL "unsupported" USING "more than 1024 shutdown functions\"
        GOBACK
    END-IF
    ADD 1 TO g-nshut
    MOVE g-nshut TO slot
    MOVE f TO shd-fn(slot)
    MOVE nargs TO shd-argc(slot)
    COMPUTE base = (slot - 1) * 16
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > nargs
        COMPUTE idx = k + 1
        CALL "bi_arg" USING BI-CALL idx av
        CALL "arr_share" USING av
        MOVE av TO shd-arg(base + k)
    END-PERFORM
    MOVE T-NULL TO R-T
    MOVE 0 TO R-H R-I
    GOBACK.
END PROGRAM bi_register_shutdown_function.
