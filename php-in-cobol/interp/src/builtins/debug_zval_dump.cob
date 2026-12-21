>>SOURCE FORMAT IS FREE
*> debug_zval_dump: var_dump with refcount and interned markers (dump_value style 4).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_debug_zval_dump.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 i     BINARY-LONG.
01 zero-n BINARY-LONG VALUE 0.
01 style BINARY-LONG VALUE 4.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "rc_begin" USING BI-BASE
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > BI-ARGC
        CALL "bi_arg" USING BI-CALL i v
        CALL "dump_value" USING v zero-n style
    END-PERFORM
    GOBACK.
END PROGRAM bi_debug_zval_dump.
