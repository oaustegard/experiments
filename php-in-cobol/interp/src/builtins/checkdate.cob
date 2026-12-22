>>SOURCE FORMAT IS FREE
*> checkdate(month, day, year)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_checkdate.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok    BINARY-LONG.
01 m     BINARY-DOUBLE SIGNED.
01 d     BINARY-DOUBLE SIGNED.
01 y     BINARY-DOUBLE SIGNED.
01 dim   BINARY-LONG.
01 flag  BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL three-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_int" USING BI-CALL one-n m
    CALL "bi_int" USING BI-CALL two-n d
    CALL "bi_int" USING BI-CALL three-n y
    MOVE 0 TO flag
    IF m >= 1 AND m <= 12 AND y >= 1 AND y <= 32767 AND d >= 1
        EVALUATE m
            WHEN 2
                MOVE 28 TO dim
                IF FUNCTION MOD(y, 4) = 0
                        AND (FUNCTION MOD(y, 100) NOT = 0 OR FUNCTION MOD(y, 400) = 0)
                    MOVE 29 TO dim
                END-IF
            WHEN 4 WHEN 6 WHEN 9 WHEN 11 MOVE 30 TO dim
            WHEN OTHER MOVE 31 TO dim
        END-EVALUATE
        IF d <= dim MOVE 1 TO flag END-IF
    END-IF
    CALL "bi_ret_bool" USING BI-CALL flag
    GOBACK.
END PROGRAM bi_checkdate.
