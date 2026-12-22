>>SOURCE FORMAT IS FREE
*> mt_srand([seed [, mode]]); MT_RAND_PHP is not implemented
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_mt_srand.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 0.
01 max-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.

01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 seed-op BINARY-LONG VALUE 1.
01 x     BINARY-DOUBLE SIGNED.
01 md    BINARY-DOUBLE SIGNED.
01 u     BINARY-LONG UNSIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF

    IF BI-ARGC = 2
        CALL "bi_int" USING BI-CALL two-n md
        IF md NOT = 0
            CALL "unsupported" USING "mt_srand with MT_RAND_PHP\"
            GOBACK
        END-IF
    END-IF
    IF BI-ARGC = 0
        CALL "rnd_bytes4" USING u
        MOVE u TO x
    ELSE
        CALL "bi_int" USING BI-CALL one-n x
    END-IF
    CALL "mt_engine" USING seed-op x
    GOBACK.
END PROGRAM bi_mt_srand.
