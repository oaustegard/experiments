>>SOURCE FORMAT IS FREE
*> forward_static_call(callable, args...): needs a class scope; this
*> interpreter has no methods, so there is never one.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_forward_static_call.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 one-n BINARY-LONG VALUE 1.
01 any-n BINARY-LONG VALUE -1.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n any-n ok
    IF ok = 0 GOBACK END-IF
    CALL "rt_throw" USING "Error\" "Cannot call forward_static_call() when no class scope is active\"
    GOBACK.
END PROGRAM bi_forward_static_call.
