>>SOURCE FORMAT IS FREE
*> Shared by the date functions: the clock, the civil calendar and the time
*> zone. There is no zone database: UTC/GMT, the fixed-offset zones and the
*> current US and EU daylight saving rules (from 2007 and 1996 on) below.
*> Another zone, or a DST zone before those years, is unsupported.
*>   clock_now sec nsec            seconds since 1970 (UTC) and nanoseconds
*>   fdiv a b q r                  floored division (r is never negative)
*>   civ_days y m d days           day number; m and d may be out of range
*>   civ_date days y m d           the inverse
*>   tz_info utc ts offset isdst abbrev    the default zone at a UTC time
*>   tz_local local ts             local seconds to a UTC timestamp

IDENTIFICATION DIVISION.
PROGRAM-ID. clock_now.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 d     PIC X(35).
01 y     BINARY-DOUBLE SIGNED.
01 m     BINARY-DOUBLE SIGNED.
01 dd    BINARY-DOUBLE SIGNED.
01 days  BINARY-DOUBLE SIGNED.
01 hh    PIC 99.
01 mi    PIC 99.
01 ss    PIC 99.
01 oh    PIC 99.
01 om    PIC 99.
01 ofs   BINARY-DOUBLE SIGNED.
01 p4    PIC 9(4).
01 p2    PIC 99.
01 p9    PIC 9(9).
LINKAGE SECTION.
01 p-sec  BINARY-DOUBLE SIGNED.
01 p-nsec BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-sec p-nsec.
    MOVE FUNCTION FORMATTED-CURRENT-DATE("YYYYMMDDThhmmss.sssssssss+hhmm") TO d
    MOVE d(1:4) TO p4
    MOVE p4 TO y
    MOVE d(5:2) TO p2
    MOVE p2 TO m
    MOVE d(7:2) TO p2
    MOVE p2 TO dd
    MOVE d(10:2) TO hh
    MOVE d(12:2) TO mi
    MOVE d(14:2) TO ss
    MOVE d(17:9) TO p9
    MOVE d(27:2) TO oh
    MOVE d(29:2) TO om
    COMPUTE ofs = oh * 3600 + om * 60
    IF d(26:1) = "-" COMPUTE ofs = 0 - ofs END-IF
    CALL "civ_days" USING y m dd days
    COMPUTE p-sec = days * 86400 + hh * 3600 + mi * 60 + ss - ofs
    MOVE p9 TO p-nsec
    GOBACK.
END PROGRAM clock_now.

IDENTIFICATION DIVISION.
PROGRAM-ID. fdiv.
DATA DIVISION.
LINKAGE SECTION.
01 a BINARY-DOUBLE SIGNED.
01 b BINARY-DOUBLE SIGNED.
01 q BINARY-DOUBLE SIGNED.
01 r BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING a b q r.
    DIVIDE a BY b GIVING q REMAINDER r
    IF r < 0
        SUBTRACT 1 FROM q
        ADD b TO r
    END-IF
    GOBACK.
END PROGRAM fdiv.

IDENTIFICATION DIVISION.
PROGRAM-ID. civ_days.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 y1    BINARY-DOUBLE SIGNED.
01 m1    BINARY-DOUBLE SIGNED.
01 q     BINARY-DOUBLE SIGNED.
01 r     BINARY-DOUBLE SIGNED.
01 era   BINARY-DOUBLE SIGNED.
01 yoe   BINARY-DOUBLE SIGNED.
01 doy   BINARY-DOUBLE SIGNED.
01 doe   BINARY-DOUBLE SIGNED.
01 t     BINARY-DOUBLE SIGNED.
01 n12   BINARY-DOUBLE SIGNED VALUE 12.
01 n400  BINARY-DOUBLE SIGNED VALUE 400.
LINKAGE SECTION.
01 p-y BINARY-DOUBLE SIGNED.
01 p-m BINARY-DOUBLE SIGNED.
01 p-d BINARY-DOUBLE SIGNED.
01 p-days BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-y p-m p-d p-days.
    COMPUTE t = p-m - 1
    CALL "fdiv" USING t n12 q r
    COMPUTE y1 = p-y + q
    COMPUTE m1 = r + 1
    IF m1 <= 2 SUBTRACT 1 FROM y1 END-IF
    CALL "fdiv" USING y1 n400 era yoe
    IF m1 > 2 SUBTRACT 3 FROM m1 ELSE ADD 9 TO m1 END-IF
    COMPUTE t = 153 * m1 + 2
    DIVIDE t BY 5 GIVING doy
    COMPUTE doe = yoe * 365 + FUNCTION INTEGER(yoe / 4)
        - FUNCTION INTEGER(yoe / 100) + doy
    COMPUTE p-days = era * 146097 + doe - 719468 + p-d - 1
    GOBACK.
END PROGRAM civ_days.

IDENTIFICATION DIVISION.
PROGRAM-ID. civ_date.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 z     BINARY-DOUBLE SIGNED.
01 era   BINARY-DOUBLE SIGNED.
01 doe   BINARY-DOUBLE SIGNED.
01 yoe   BINARY-DOUBLE SIGNED.
01 doy   BINARY-DOUBLE SIGNED.
01 mp    BINARY-DOUBLE SIGNED.
01 a1    BINARY-DOUBLE SIGNED.
01 a2    BINARY-DOUBLE SIGNED.
01 a3    BINARY-DOUBLE SIGNED.
01 t     BINARY-DOUBLE SIGNED.
01 n146097 BINARY-DOUBLE SIGNED VALUE 146097.
LINKAGE SECTION.
01 p-days BINARY-DOUBLE SIGNED.
01 p-y BINARY-DOUBLE SIGNED.
01 p-m BINARY-DOUBLE SIGNED.
01 p-d BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-days p-y p-m p-d.
    COMPUTE z = p-days + 719468
    CALL "fdiv" USING z n146097 era doe
    DIVIDE doe BY 1460 GIVING a1
    DIVIDE doe BY 36524 GIVING a2
    DIVIDE doe BY 146096 GIVING a3
    COMPUTE t = doe - a1 + a2 - a3
    DIVIDE t BY 365 GIVING yoe
    DIVIDE yoe BY 4 GIVING a1
    DIVIDE yoe BY 100 GIVING a2
    COMPUTE doy = doe - (365 * yoe + a1 - a2)
    COMPUTE t = 5 * doy + 2
    DIVIDE t BY 153 GIVING mp
    COMPUTE t = 153 * mp + 2
    DIVIDE t BY 5 GIVING a1
    COMPUTE p-d = doy - a1 + 1
    IF mp < 10 COMPUTE p-m = mp + 3 ELSE COMPUTE p-m = mp - 9 END-IF
    COMPUTE p-y = yoe + era * 400
    IF p-m <= 2 ADD 1 TO p-y END-IF
    GOBACK.
END PROGRAM civ_date.

*> nth_sunday y m n days: the n-th Sunday of the month (n 0: the last one)
IDENTIFICATION DIVISION.
PROGRAM-ID. nth_sunday.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 first-d BINARY-DOUBLE SIGNED.
01 mm   BINARY-DOUBLE SIGNED.
01 one-d BINARY-DOUBLE SIGNED VALUE 1.
01 t    BINARY-DOUBLE SIGNED.
01 q    BINARY-DOUBLE SIGNED.
01 wd   BINARY-DOUBLE SIGNED.
01 n7   BINARY-DOUBLE SIGNED VALUE 7.
LINKAGE SECTION.
01 p-y BINARY-DOUBLE SIGNED.
01 p-m BINARY-DOUBLE SIGNED.
01 p-n BINARY-DOUBLE SIGNED.
01 p-days BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-y p-m p-n p-days.
    MOVE p-m TO mm
    IF p-n = 0 ADD 1 TO mm END-IF
    CALL "civ_days" USING p-y mm one-d first-d
    IF p-n = 0 SUBTRACT 1 FROM first-d END-IF
    *> weekday, 0 = Sunday (1970-01-01 was a Thursday)
    COMPUTE t = first-d + 4
    CALL "fdiv" USING t n7 q wd
    IF p-n = 0
        COMPUTE p-days = first-d - wd
    ELSE
        COMPUTE t = 7 - wd
        CALL "fdiv" USING t n7 q wd
        COMPUTE p-days = first-d + wd + 7 * (p-n - 1)
    END-IF
    GOBACK.
END PROGRAM nth_sunday.

IDENTIFICATION DIVISION.
PROGRAM-ID. tz_info.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
*> zone, standard offset in minutes, rule (0 none, 1 US, 2 EU), names
01 zone-data.
   05 FILLER PIC X(44) VALUE "utc                 +0000UTC  UTC".
   05 FILLER PIC X(44) VALUE "gmt                 +0000GMT  GMT".
   05 FILLER PIC X(44) VALUE "europe/london       +0002GMT  BST".
   05 FILLER PIC X(44) VALUE "europe/dublin       +0002GMT  IST".
   05 FILLER PIC X(44) VALUE "europe/lisbon       +0002WET  WEST".
   05 FILLER PIC X(44) VALUE "europe/paris        +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/berlin       +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/madrid       +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/rome         +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/amsterdam    +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/brussels     +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/vienna       +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/zurich       +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/oslo         +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/stockholm    +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/copenhagen   +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/warsaw       +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/prague       +0602CET  CEST".
   05 FILLER PIC X(44) VALUE "europe/helsinki     +1202EET  EEST".
   05 FILLER PIC X(44) VALUE "europe/athens       +1202EET  EEST".
   05 FILLER PIC X(44) VALUE "america/new_york    -3001EST  EDT".
   05 FILLER PIC X(44) VALUE "america/toronto     -3001EST  EDT".
   05 FILLER PIC X(44) VALUE "america/chicago     -3601CST  CDT".
   05 FILLER PIC X(44) VALUE "america/denver      -4201MST  MDT".
   05 FILLER PIC X(44) VALUE "america/phoenix     -4200MST  MST".
   05 FILLER PIC X(44) VALUE "america/los_angeles -4801PST  PDT".
   05 FILLER PIC X(44) VALUE "america/anchorage   -5401AKST AKDT".
   05 FILLER PIC X(44) VALUE "asia/dubai          +2400+04  +04".
   05 FILLER PIC X(44) VALUE "asia/kolkata        +3300IST  IST".
   05 FILLER PIC X(44) VALUE "asia/shanghai       +4800CST  CST".
   05 FILLER PIC X(44) VALUE "asia/hong_kong      +4800HKT  HKT".
   05 FILLER PIC X(44) VALUE "asia/singapore      +4800+08  +08".
   05 FILLER PIC X(44) VALUE "asia/tokyo          +5400JST  JST".
01 zone-tab REDEFINES zone-data.
   05 z-ent OCCURS 33 TIMES.
      10 z-name PIC X(20).
      10 z-sign PIC X.
      10 z-mins PIC 999.
      10 z-rule PIC 9.
      10 z-std  PIC X(5).
      10 z-dst  PIC X(5).
      10 FILLER PIC X(9).
01 nm    PIC X(20).
01 i     BINARY-LONG.
01 zi    BINARY-LONG.
01 std   BINARY-DOUBLE SIGNED.
01 days  BINARY-DOUBLE SIGNED.
01 y     BINARY-DOUBLE SIGNED.
01 m     BINARY-DOUBLE SIGNED.
01 d     BINARY-DOUBLE SIGNED.
01 secs  BINARY-DOUBLE SIGNED.
01 q     BINARY-DOUBLE SIGNED.
01 r     BINARY-DOUBLE SIGNED.
01 n86400 BINARY-DOUBLE SIGNED VALUE 86400.
01 mon-a BINARY-DOUBLE SIGNED.
01 nth-a   BINARY-DOUBLE SIGNED.
01 mon-b BINARY-DOUBLE SIGNED.
01 nth-b   BINARY-DOUBLE SIGNED.
01 start-d BINARY-DOUBLE SIGNED.
01 end-d   BINARY-DOUBLE SIGNED.
01 start-t BINARY-DOUBLE SIGNED.
01 end-t   BINARY-DOUBLE SIGNED.
01 first-year BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-utc    BINARY-DOUBLE SIGNED.
01 p-ofs    BINARY-DOUBLE SIGNED.
01 p-dst    BINARY-LONG.
01 p-abbrev PIC X(5).
PROCEDURE DIVISION USING p-utc p-ofs p-dst p-abbrev.
    MOVE 0 TO p-ofs p-dst
    MOVE "UTC" TO p-abbrev
    IF g-tz-len = 0 GOBACK END-IF
    MOVE 0 TO zi
    IF g-tz-len <= 20
        MOVE FUNCTION LOWER-CASE(g-tz(1:g-tz-len)) TO nm
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > 33 OR zi > 0
            IF z-name(i) = nm MOVE i TO zi END-IF
        END-PERFORM
    END-IF
    IF zi = 0
        CALL "unsupported" USING "dates in this time zone\"
        GOBACK
    END-IF
    COMPUTE std = z-mins(zi) * 60
    IF z-sign(zi) = "-" COMPUTE std = 0 - std END-IF
    MOVE std TO p-ofs
    MOVE z-std(zi) TO p-abbrev
    IF z-rule(zi) = 0 GOBACK END-IF
    CALL "fdiv" USING p-utc n86400 days secs
    CALL "civ_date" USING days y m d
    IF z-rule(zi) = 1 MOVE 2007 TO first-year ELSE MOVE 1996 TO first-year END-IF
    IF y < first-year
        CALL "unsupported" USING "daylight saving time before the current rules\"
        GOBACK
    END-IF
    IF z-rule(zi) = 1
        *> US: 2nd Sunday of March to 1st Sunday of November, 02:00 local
        MOVE 3 TO mon-a
        MOVE 2 TO nth-a
        MOVE 11 TO mon-b
        MOVE 1 TO nth-b
    ELSE
        *> EU: last Sunday of March to last Sunday of October, 01:00 UTC
        MOVE 3 TO mon-a
        MOVE 10 TO mon-b
        MOVE 0 TO nth-a nth-b
    END-IF
    CALL "nth_sunday" USING y mon-a nth-a start-d
    CALL "nth_sunday" USING y mon-b nth-b end-d
    IF z-rule(zi) = 1
        COMPUTE start-t = start-d * 86400 + 7200 - std
        COMPUTE end-t = end-d * 86400 + 7200 - std - 3600
    ELSE
        COMPUTE start-t = start-d * 86400 + 3600
        COMPUTE end-t = end-d * 86400 + 3600
    END-IF
    IF p-utc >= start-t AND p-utc < end-t
        ADD 3600 TO p-ofs
        MOVE 1 TO p-dst
        MOVE z-dst(zi) TO p-abbrev
    END-IF
    GOBACK.
END PROGRAM tz_info.

IDENTIFICATION DIVISION.
PROGRAM-ID. tz_local.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 guess BINARY-DOUBLE SIGNED.
01 ofs   BINARY-DOUBLE SIGNED.
01 ofs2  BINARY-DOUBLE SIGNED.
01 dst   BINARY-LONG.
01 ab    PIC X(5).
LINKAGE SECTION.
01 p-local BINARY-DOUBLE SIGNED.
01 p-ts    BINARY-DOUBLE SIGNED.
PROCEDURE DIVISION USING p-local p-ts.
    CALL "tz_info" USING p-local ofs dst ab
    COMPUTE guess = p-local - ofs
    CALL "tz_info" USING guess ofs2 dst ab
    COMPUTE p-ts = p-local - ofs2
    CALL "tz_info" USING p-ts ofs dst ab
    *> a time that the spring change skips moves forward
    IF ofs NOT = ofs2
        COMPUTE p-ts = p-local - FUNCTION MIN(ofs ofs2)
    END-IF
    GOBACK.
END PROGRAM tz_local.
