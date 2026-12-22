>>SOURCE FORMAT IS FREE
*> date(format [, timestamp]). date_format BI-CALL utc: utc 1 for gmdate.
IDENTIFICATION DIVISION.
PROGRAM-ID. date_format.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==t==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 ts    BINARY-DOUBLE SIGNED.
01 nsec  BINARY-DOUBLE SIGNED.
01 loc   BINARY-DOUBLE SIGNED.
01 ofs   BINARY-DOUBLE SIGNED.
01 dst   BINARY-LONG.
01 ab    PIC X(5).
01 days  BINARY-DOUBLE SIGNED.
01 secs  BINARY-DOUBLE SIGNED.
01 n86400 BINARY-DOUBLE SIGNED VALUE 86400.
01 n7    BINARY-DOUBLE SIGNED VALUE 7.
01 y     BINARY-DOUBLE SIGNED.
01 m     BINARY-DOUBLE SIGNED.
01 d     BINARY-DOUBLE SIGNED.
01 hh    BINARY-DOUBLE SIGNED.
01 mi    BINARY-DOUBLE SIGNED.
01 ss    BINARY-DOUBLE SIGNED.
01 h12   BINARY-DOUBLE SIGNED.
01 wd    BINARY-DOUBLE SIGNED.
01 yd    BINARY-DOUBLE SIGNED.
01 jan1  BINARY-DOUBLE SIGNED.
01 one-d BINARY-DOUBLE SIGNED VALUE 1.
01 thu   BINARY-DOUBLE SIGNED.
01 iso-y BINARY-DOUBLE SIGNED.
01 iso-w BINARY-DOUBLE SIGNED.
01 ty    BINARY-DOUBLE SIGNED.
01 tm    BINARY-DOUBLE SIGNED.
01 td    BINARY-DOUBLE SIGNED.
01 dim   BINARY-DOUBLE SIGNED.
01 leap  BINARY-LONG.
01 q     BINARY-DOUBLE SIGNED.
01 r     BINARY-DOUBLE SIGNED.
01 v     BINARY-DOUBLE SIGNED.
01 width BINARY-LONG.
01 ed    PIC -(19)9.
01 num   PIC X(24).
01 nl    BINARY-LONG.
01 i     BINARY-LONG.
01 o     BINARY-LONG.
01 fc    PIC X.
01 piece PIC X(64).
01 pl    BINARY-LONG.
01 sign-c PIC X.
01 oh    BINARY-DOUBLE SIGNED.
01 om    BINARY-DOUBLE SIGNED.
01 aofs  BINARY-DOUBLE SIGNED.
01 n3600 BINARY-DOUBLE SIGNED VALUE 3600.
01 colon-f BINARY-LONG.
01 day-names PIC X(63) VALUE "Sunday   Monday   Tuesday  WednesdayThursday Friday   Saturday ".
01 day-tab REDEFINES day-names.
   05 day-nm PIC X(9) OCCURS 7 TIMES.
01 mon-names PIC X(108) VALUE "January  February March    April    May      June     July     August   SeptemberOctober  November December ".
01 mon-tab REDEFINES mon-names.
   05 mon-nm PIC X(9) OCCURS 12 TIMES.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-utc BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-utc.
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n f
    CALL "bi_arg" USING BI-CALL two-n t
    IF t-t = T-NULL
        CALL "clock_now" USING ts nsec
    ELSE
        CALL "val_int" USING t ts
    END-IF
    MOVE 0 TO ofs dst
    MOVE "GMT" TO ab
    IF p-utc = 0
        CALL "tz_info" USING ts ofs dst ab
        IF g-halt NOT = 0 GOBACK END-IF
    END-IF
    COMPUTE loc = ts + ofs
    CALL "fdiv" USING loc n86400 days secs
    CALL "civ_date" USING days y m d
    DIVIDE secs BY 3600 GIVING hh REMAINDER r
    DIVIDE r BY 60 GIVING mi REMAINDER ss
    COMPUTE q = days + 4
    CALL "fdiv" USING q n7 v wd
    CALL "civ_days" USING y one-d one-d jan1
    COMPUTE yd = days - jan1
    MOVE 0 TO leap
    IF FUNCTION MOD(y, 4) = 0 AND (FUNCTION MOD(y, 100) NOT = 0 OR FUNCTION MOD(y, 400) = 0)
        MOVE 1 TO leap
    END-IF
    EVALUATE m
        WHEN 2 COMPUTE dim = 28 + leap
        WHEN 4 WHEN 6 WHEN 9 WHEN 11 MOVE 30 TO dim
        WHEN OTHER MOVE 31 TO dim
    END-EVALUATE
    *> ISO week: the week belongs to the year of its Thursday
    IF wd = 0 COMPUTE thu = days - 3 ELSE COMPUTE thu = days + 4 - wd END-IF
    CALL "civ_date" USING thu iso-y tm td
    CALL "civ_days" USING iso-y one-d one-d ty
    COMPUTE iso-w = (thu - ty) / 7 + 1
    COMPUTE q = thu - ty
    DIVIDE q BY 7 GIVING iso-w
    ADD 1 TO iso-w
    DIVIDE hh BY 12 GIVING q REMAINDER h12
    IF h12 = 0 MOVE 12 TO h12 END-IF

    MOVE g-htop TO o
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > f-i
        MOVE g-heap(f-h + i - 1:1) TO fc
        IF fc = "\"
            IF i < f-i
                ADD 1 TO i
                MOVE g-heap(f-h + i - 1:1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            ELSE
                MOVE x"00" TO g-heap(g-htop:1)
                ADD 1 TO g-htop
            END-IF
        ELSE
            PERFORM ONE-CHAR
        END-IF
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.

ONE-CHAR.
    EVALUATE fc
        WHEN "d" MOVE d TO v MOVE 2 TO width PERFORM PUT-NUM
        WHEN "j" MOVE d TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "D" MOVE day-nm(wd + 1)(1:3) TO piece MOVE 3 TO pl PERFORM PUT-PIECE
        WHEN "l" MOVE day-nm(wd + 1) TO piece PERFORM PUT-TRIMMED
        WHEN "N"
            MOVE wd TO v
            IF v = 0 MOVE 7 TO v END-IF
            MOVE 1 TO width
            PERFORM PUT-NUM
        WHEN "w" MOVE wd TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "S"
            MOVE "th" TO piece
            IF d < 11 OR d > 13
                EVALUATE FUNCTION MOD(d, 10)
                    WHEN 1 MOVE "st" TO piece
                    WHEN 2 MOVE "nd" TO piece
                    WHEN 3 MOVE "rd" TO piece
                END-EVALUATE
            END-IF
            MOVE 2 TO pl
            PERFORM PUT-PIECE
        WHEN "z" MOVE yd TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "W" MOVE iso-w TO v MOVE 2 TO width PERFORM PUT-NUM
        WHEN "F" MOVE mon-nm(m) TO piece PERFORM PUT-TRIMMED
        WHEN "M" MOVE mon-nm(m)(1:3) TO piece MOVE 3 TO pl PERFORM PUT-PIECE
        WHEN "m" MOVE m TO v MOVE 2 TO width PERFORM PUT-NUM
        WHEN "n" MOVE m TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "t" MOVE dim TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "L" MOVE leap TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "o" MOVE iso-y TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "Y" MOVE y TO v MOVE 4 TO width PERFORM PUT-NUM
        WHEN "X" WHEN "x"
            IF y >= 0 AND (fc = "X" OR y >= 10000)
                MOVE "+" TO piece
                MOVE 1 TO pl
                PERFORM PUT-PIECE
            END-IF
            MOVE y TO v
            MOVE 4 TO width
            PERFORM PUT-NUM
        WHEN "y"
            DIVIDE y BY 100 GIVING q REMAINDER v
            IF v < 0 MOVE 1 TO width ELSE MOVE 2 TO width END-IF
            PERFORM PUT-NUM
        WHEN "a"
            IF hh >= 12 MOVE "pm" TO piece ELSE MOVE "am" TO piece END-IF
            MOVE 2 TO pl
            PERFORM PUT-PIECE
        WHEN "A"
            IF hh >= 12 MOVE "PM" TO piece ELSE MOVE "AM" TO piece END-IF
            MOVE 2 TO pl
            PERFORM PUT-PIECE
        WHEN "B"
            COMPUTE q = ts + 3600
            CALL "fdiv" USING q n86400 v r
            COMPUTE v = r * 1000 / 86400
            MOVE 3 TO width
            PERFORM PUT-NUM
        WHEN "g" MOVE h12 TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "G" MOVE hh TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "h" MOVE h12 TO v MOVE 2 TO width PERFORM PUT-NUM
        WHEN "H" MOVE hh TO v MOVE 2 TO width PERFORM PUT-NUM
        WHEN "i" MOVE mi TO v MOVE 2 TO width PERFORM PUT-NUM
        WHEN "s" MOVE ss TO v MOVE 2 TO width PERFORM PUT-NUM
        WHEN "u" MOVE "000000" TO piece MOVE 6 TO pl PERFORM PUT-PIECE
        WHEN "v" MOVE "000" TO piece MOVE 3 TO pl PERFORM PUT-PIECE
        WHEN "e"
            IF p-utc = 1 OR g-tz-len = 0
                MOVE "UTC" TO piece
                MOVE 3 TO pl
                PERFORM PUT-PIECE
            ELSE
                MOVE g-tz(1:g-tz-len) TO g-heap(g-htop:g-tz-len)
                ADD g-tz-len TO g-htop
            END-IF
        WHEN "I" MOVE dst TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "O" MOVE 0 TO colon-f PERFORM PUT-OFFSET
        WHEN "P" MOVE 1 TO colon-f PERFORM PUT-OFFSET
        WHEN "p"
            IF ofs = 0
                MOVE "Z" TO piece
                MOVE 1 TO pl
                PERFORM PUT-PIECE
            ELSE
                MOVE 1 TO colon-f
                PERFORM PUT-OFFSET
            END-IF
        WHEN "T" MOVE ab TO piece PERFORM PUT-TRIMMED
        WHEN "Z" MOVE ofs TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "U" MOVE ts TO v MOVE 1 TO width PERFORM PUT-NUM
        WHEN "c"
            PERFORM PUT-SHORT-YEAR
            MOVE "-" TO piece PERFORM PUT-ONE
            MOVE m TO v MOVE 2 TO width PERFORM PUT-NUM
            MOVE "-" TO piece PERFORM PUT-ONE
            MOVE d TO v MOVE 2 TO width PERFORM PUT-NUM
            MOVE "T" TO piece PERFORM PUT-ONE
            PERFORM PUT-CLOCK
            MOVE 1 TO colon-f
            PERFORM PUT-OFFSET
        WHEN "r"
            MOVE day-nm(wd + 1)(1:3) TO piece MOVE 3 TO pl PERFORM PUT-PIECE
            MOVE ", " TO piece MOVE 2 TO pl PERFORM PUT-PIECE
            MOVE d TO v MOVE 2 TO width PERFORM PUT-NUM
            MOVE " " TO piece PERFORM PUT-ONE
            MOVE mon-nm(m)(1:3) TO piece MOVE 3 TO pl PERFORM PUT-PIECE
            MOVE " " TO piece PERFORM PUT-ONE
            PERFORM PUT-SHORT-YEAR
            MOVE " " TO piece PERFORM PUT-ONE
            PERFORM PUT-CLOCK
            MOVE " " TO piece PERFORM PUT-ONE
            MOVE 0 TO colon-f
            PERFORM PUT-OFFSET
        WHEN OTHER
            MOVE fc TO g-heap(g-htop:1)
            ADD 1 TO g-htop
    END-EVALUATE.

*> the year of "c" and "r": four characters, the sign included
PUT-SHORT-YEAR.
    MOVE y TO v
    IF y < 0 MOVE 3 TO width ELSE MOVE 4 TO width END-IF
    PERFORM PUT-NUM.

PUT-CLOCK.
    MOVE hh TO v MOVE 2 TO width PERFORM PUT-NUM
    MOVE ":" TO piece PERFORM PUT-ONE
    MOVE mi TO v MOVE 2 TO width PERFORM PUT-NUM
    MOVE ":" TO piece PERFORM PUT-ONE
    MOVE ss TO v MOVE 2 TO width PERFORM PUT-NUM.

PUT-OFFSET.
    IF ofs < 0 MOVE "-" TO piece ELSE MOVE "+" TO piece END-IF
    PERFORM PUT-ONE
    COMPUTE aofs = FUNCTION ABS(ofs)
    DIVIDE aofs BY 3600 GIVING oh REMAINDER om
    DIVIDE om BY 60 GIVING om
    MOVE oh TO v MOVE 2 TO width PERFORM PUT-NUM
    IF colon-f = 1
        MOVE ":" TO piece
        PERFORM PUT-ONE
    END-IF
    MOVE om TO v MOVE 2 TO width PERFORM PUT-NUM.

*> v with at least width digits
PUT-NUM.
    IF v < 0
        MOVE "-" TO g-heap(g-htop:1)
        ADD 1 TO g-htop
        COMPUTE v = 0 - v
    END-IF
    MOVE v TO ed
    MOVE FUNCTION TRIM(ed) TO num
    MOVE 0 TO nl
    INSPECT num TALLYING nl FOR CHARACTERS BEFORE INITIAL SPACE
    PERFORM UNTIL width <= nl
        MOVE "0" TO g-heap(g-htop:1)
        ADD 1 TO g-htop
        SUBTRACT 1 FROM width
    END-PERFORM
    MOVE num(1:nl) TO g-heap(g-htop:nl)
    ADD nl TO g-htop.

PUT-ONE.
    MOVE piece(1:1) TO g-heap(g-htop:1)
    ADD 1 TO g-htop.

PUT-PIECE.
    MOVE piece(1:pl) TO g-heap(g-htop:pl)
    ADD pl TO g-htop.

PUT-TRIMMED.
    MOVE 0 TO pl
    INSPECT piece TALLYING pl FOR CHARACTERS BEFORE INITIAL SPACE
    PERFORM PUT-PIECE.
END PROGRAM date_format.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_date.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 utc BINARY-LONG VALUE 0.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "date_format" USING BI-CALL utc
    GOBACK.
END PROGRAM bi_date.
