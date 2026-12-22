>>SOURCE FORMAT IS FREE
*> filemtime(path). The runtime gives the time as local date and time, turned
*> back into a timestamp with the machine's present offset from UTC.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_filemtime.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 path-b PIC X(1028).
01 kind  BINARY-LONG.
01 info.
   05 f-size PIC X(8) COMP-X.
   05 f-dd   PIC X COMP-X.
   05 f-mm   PIC X COMP-X.
   05 f-yy   PIC XX COMP-X.
   05 f-hh   PIC X COMP-X.
   05 f-mi   PIC X COMP-X.
   05 f-ss   PIC X COMP-X.
   05 f-hs   PIC X COMP-X.
01 y     BINARY-DOUBLE SIGNED.
01 m     BINARY-DOUBLE SIGNED.
01 d     BINARY-DOUBLE SIGNED.
01 days  BINARY-DOUBLE SIGNED.
01 ts    BINARY-DOUBLE SIGNED.
01 now-d PIC X(21).
01 oh    PIC 99.
01 om    PIC 99.
01 ofs   BINARY-DOUBLE SIGNED.
01 msg   PIC X(1100).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "path_stat" USING BI-CALL path-b kind info
    IF kind = 0
        MOVE SPACES TO msg
        STRING "filemtime(): stat failed for " FUNCTION TRIM(path-b TRAILING) "\"
            DELIMITED BY SIZE INTO msg
        CALL "rt_warn" USING msg
        MOVE T-FALSE TO R-T
        GOBACK
    END-IF
    MOVE f-yy TO y
    MOVE f-mm TO m
    MOVE f-dd TO d
    CALL "civ_days" USING y m d days
    MOVE FUNCTION CURRENT-DATE TO now-d
    MOVE now-d(18:2) TO oh
    MOVE now-d(20:2) TO om
    COMPUTE ofs = oh * 3600 + om * 60
    IF now-d(17:1) = "-" COMPUTE ofs = 0 - ofs END-IF
    COMPUTE ts = days * 86400 + f-hh * 3600 + f-mi * 60 + f-ss - ofs
    CALL "bi_ret_int" USING BI-CALL ts
    GOBACK.
END PROGRAM bi_filemtime.
