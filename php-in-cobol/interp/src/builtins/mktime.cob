>>SOURCE FORMAT IS FREE
*> mktime(hour [, minute, second, month, day, year]) and gmmktime: parts that
*> are left out come from the current time; out of range parts carry over.
IDENTIFICATION DIVISION.
PROGRAM-ID. mk_time.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
01 one-n BINARY-LONG VALUE 1.
01 six-n BINARY-LONG VALUE 6.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 parts.
   05 part BINARY-DOUBLE SIGNED OCCURS 6 TIMES.
01 ts    BINARY-DOUBLE SIGNED.
01 nsec  BINARY-DOUBLE SIGNED.
01 loc   BINARY-DOUBLE SIGNED.
01 ofs   BINARY-DOUBLE SIGNED.
01 dst   BINARY-LONG.
01 ab    PIC X(5).
01 days  BINARY-DOUBLE SIGNED.
01 secs  BINARY-DOUBLE SIGNED.
01 n86400 BINARY-DOUBLE SIGNED VALUE 86400.
01 y     BINARY-DOUBLE SIGNED.
01 m     BINARY-DOUBLE SIGNED.
01 d     BINARY-DOUBLE SIGNED.
01 r     BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-utc BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-utc.
    CALL "bi_argc" USING BI-CALL one-n six-n ok
    IF ok = 0 GOBACK END-IF
    CALL "clock_now" USING ts nsec
    MOVE 0 TO ofs
    IF p-utc = 0
        CALL "tz_info" USING ts ofs dst ab
    END-IF
    COMPUTE loc = ts + ofs
    CALL "fdiv" USING loc n86400 days secs
    CALL "civ_date" USING days y m d
    DIVIDE secs BY 3600 GIVING part(1) REMAINDER r
    DIVIDE r BY 60 GIVING part(2) REMAINDER part(3)
    MOVE m TO part(4)
    MOVE d TO part(5)
    MOVE y TO part(6)
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > BI-ARGC
        CALL "bi_arg" USING BI-CALL i a
        IF a-t NOT = T-NULL
            CALL "val_int" USING a part(i)
            IF i = 6 AND part(6) >= 0 AND part(6) <= 100
                IF part(6) < 70 ADD 2000 TO part(6) ELSE ADD 1900 TO part(6) END-IF
            END-IF
        END-IF
    END-PERFORM
    CALL "civ_days" USING part(6) part(4) part(5) days
    COMPUTE loc = days * 86400 + part(1) * 3600 + part(2) * 60 + part(3)
    IF p-utc = 0
        CALL "tz_local" USING loc ts
    ELSE
        MOVE loc TO ts
    END-IF
    CALL "bi_ret_int" USING BI-CALL ts
    GOBACK.
END PROGRAM mk_time.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_mktime.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 utc BINARY-LONG VALUE 0.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "mk_time" USING BI-CALL utc
    GOBACK.
END PROGRAM bi_mktime.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_gmmktime.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 utc BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "mk_time" USING BI-CALL utc
    GOBACK.
END PROGRAM bi_gmmktime.
