>>SOURCE FORMAT IS FREE
*> strtotime(text [, baseTimestamp]). The forms web scripts write:
*>   now today midnight noon yesterday tomorrow, @timestamp
*>   YYYY-MM-DD, YYYY/MM/DD, MM/DD/YYYY, DD-MM-YYYY, DD.MM.YYYY,
*>   "5 March 2024", "March 5th, 2024", "Mar 5"
*>   HH:MM[:SS][.f] [am|pm], 3pm, a T between date and time, Z/UTC/GMT/+HH:MM
*>   [+-]N unit [ago], next|last|previous|this unit|weekday, weekday names,
*>   first|last day of this|next|last month
*> Anything else gives false, which PHP gives only for text it cannot read
*> either: rarer PHP forms are not recognised here.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strtotime.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==b==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
*> tokens: 1 number, 2 word, 3 single character; gap = 1 after white space
01 ntok  BINARY-LONG.
01 toks.
   05 tok OCCURS 66 TIMES.
      10 tt  BINARY-LONG.
      10 tw  PIC X(12).
      10 tv  BINARY-DOUBLE SIGNED.
      10 tl  BINARY-LONG.
      10 gap BINARY-LONG.
01 p     BINARY-LONG.
01 i     BINARY-LONG.
01 k     BINARY-LONG.
01 sp-f  BINARY-LONG.
01 zc    PIC X.
01 dg    PIC 9.
01 bad   BINARY-LONG.
01 base  BINARY-DOUBLE SIGNED.
01 nsec  BINARY-DOUBLE SIGNED.
01 ts    BINARY-DOUBLE SIGNED.
01 loc   BINARY-DOUBLE SIGNED.
01 ofs   BINARY-DOUBLE SIGNED.
01 zofs  BINARY-DOUBLE SIGNED.
01 zset  BINARY-LONG.
01 dst   BINARY-LONG.
01 ab    PIC X(5).
01 days  BINARY-DOUBLE SIGNED.
01 secs  BINARY-DOUBLE SIGNED.
01 n86400 BINARY-DOUBLE SIGNED VALUE 86400.
01 n7    BINARY-DOUBLE SIGNED VALUE 7.
01 y     BINARY-DOUBLE SIGNED.
01 mo    BINARY-DOUBLE SIGNED.
01 d     BINARY-DOUBLE SIGNED.
01 hh    BINARY-DOUBLE SIGNED.
01 mi    BINARY-DOUBLE SIGNED.
01 ss    BINARY-DOUBLE SIGNED.
01 r     BINARY-DOUBLE SIGNED.
01 q     BINARY-DOUBLE SIGNED.
01 wd    BINARY-DOUBLE SIGNED.
01 rel-y BINARY-DOUBLE SIGNED.
01 rel-m BINARY-DOUBLE SIGNED.
01 rel-d BINARY-DOUBLE SIGNED.
01 rel-s BINARY-DOUBLE SIGNED.
01 want-wd BINARY-DOUBLE SIGNED.
01 wd-mode BINARY-LONG.
01 week-f  BINARY-LONG.
01 edge-f  BINARY-LONG.
01 date-f  BINARY-LONG.
01 time-f  BINARY-LONG.
01 reset-f BINARY-LONG.
01 amount  BINARY-DOUBLE SIGNED.
01 sgn     BINARY-DOUBLE SIGNED.
01 mon-n   BINARY-LONG.
01 wd-n    BINARY-LONG.
01 unit-n  BINARY-LONG.
01 unit-w  PIC X(12).
01 w       PIC X(12).
01 mon-names PIC X(108) VALUE "january  february march    april    may      june     july     august   septemberoctober  november december ".
01 mon-tab REDEFINES mon-names.
   05 mon-nm PIC X(9) OCCURS 12 TIMES.
01 day-names PIC X(63) VALUE "sunday   monday   tuesday  wednesdaythursday friday   saturday ".
01 day-tab REDEFINES day-names.
   05 day-nm PIC X(9) OCCURS 7 TIMES.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_arg" USING BI-CALL two-n b
    IF b-t = T-NULL
        CALL "clock_now" USING base nsec
    ELSE
        CALL "val_int" USING b base
    END-IF
    MOVE T-FALSE TO R-T
    MOVE 0 TO R-H R-I
    IF s-i < 1 OR s-i > 64 GOBACK END-IF
    PERFORM TOKENIZE
    IF ntok = 0 AND i <= s-i GOBACK END-IF
    MOVE 0 TO bad zset zofs date-f time-f reset-f wd-mode edge-f week-f
    MOVE 0 TO rel-y rel-m rel-d rel-s
    IF tw(1) = "@" AND ntok >= 2
        PERFORM AT-FORM
        GOBACK
    END-IF
    *> the base time, broken down in the default zone
    CALL "tz_info" USING base ofs dst ab
    IF g-halt NOT = 0 GOBACK END-IF
    COMPUTE loc = base + ofs
    CALL "fdiv" USING loc n86400 days secs
    CALL "civ_date" USING days y mo d
    DIVIDE secs BY 3600 GIVING hh REMAINDER r
    DIVIDE r BY 60 GIVING mi REMAINDER ss
    MOVE 1 TO p
    PERFORM UNTIL p > ntok OR bad = 1
        PERFORM ONE-ITEM
    END-PERFORM
    IF bad = 1 GOBACK END-IF
    PERFORM APPLY
    MOVE T-INT TO R-T
    MOVE ts TO R-I
    GOBACK.

TOKENIZE.
    MOVE 0 TO ntok sp-f
    INITIALIZE toks
    MOVE 1 TO i
    PERFORM UNTIL i > s-i
        MOVE FUNCTION LOWER-CASE(g-heap(s-h + i - 1:1)) TO zc
        EVALUATE TRUE
            WHEN zc = " " OR zc = x"09" OR zc = x"0A" OR zc = x"0D"
                MOVE 1 TO sp-f
                ADD 1 TO i
            WHEN ntok >= 64
                MOVE 0 TO ntok
                EXIT PERFORM
            WHEN zc >= "0" AND zc <= "9"
                ADD 1 TO ntok
                MOVE 1 TO tt(ntok)
                MOVE sp-f TO gap(ntok)
                MOVE 0 TO sp-f
                PERFORM UNTIL i > s-i
                    MOVE g-heap(s-h + i - 1:1) TO zc
                    IF zc < "0" OR zc > "9" EXIT PERFORM END-IF
                    MOVE zc TO dg
                    IF tl(ntok) < 17 COMPUTE tv(ntok) = tv(ntok) * 10 + dg END-IF
                    ADD 1 TO tl(ntok)
                    ADD 1 TO i
                END-PERFORM
            WHEN zc >= "a" AND zc <= "z"
                ADD 1 TO ntok
                MOVE 2 TO tt(ntok)
                MOVE sp-f TO gap(ntok)
                MOVE 0 TO sp-f
                PERFORM UNTIL i > s-i
                    MOVE FUNCTION LOWER-CASE(g-heap(s-h + i - 1:1)) TO zc
                    IF zc < "a" OR zc > "z" EXIT PERFORM END-IF
                    ADD 1 TO tl(ntok)
                    IF tl(ntok) <= 12
                        MOVE zc TO tw(ntok)(tl(ntok):1)
                    END-IF
                    ADD 1 TO i
                END-PERFORM
                IF tl(ntok) > 12 MOVE "?" TO tw(ntok) END-IF
            WHEN OTHER
                ADD 1 TO ntok
                MOVE 3 TO tt(ntok)
                MOVE zc TO tw(ntok)
                MOVE sp-f TO gap(ntok)
                MOVE 0 TO sp-f
                ADD 1 TO i
        END-EVALUATE
    END-PERFORM.

AT-FORM.
    MOVE 2 TO p
    MOVE 1 TO sgn
    IF tw(p) = "-"
        MOVE -1 TO sgn
        ADD 1 TO p
    END-IF
    IF tt(p) = 1 AND p = ntok
        COMPUTE ts = sgn * tv(p)
        MOVE T-INT TO R-T
        MOVE ts TO R-I
    END-IF.

*> month number (mon-n) and weekday number + 1 (wd-n) of the word w
NAME-LOOKUP.
    MOVE 0 TO mon-n wd-n
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > 12
        IF w = mon-nm(k) OR (w(4:9) = SPACES AND w(1:3) = mon-nm(k)(1:3) AND w(3:1) NOT = SPACE)
            MOVE k TO mon-n
        END-IF
    END-PERFORM
    IF w = "sept" MOVE 9 TO mon-n END-IF
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > 7
        IF w = day-nm(k) OR (w(4:9) = SPACES AND w(1:3) = day-nm(k)(1:3) AND w(3:1) NOT = SPACE)
            MOVE k TO wd-n
        END-IF
    END-PERFORM.

*> unit-n: 1 second, 2 minute, 3 hour, 4 day, 5 week, 6 fortnight, 7 month,
*> 8 year, 0 none
UNIT-LOOKUP.
    EVALUATE unit-w
        WHEN "sec" WHEN "secs" WHEN "second" WHEN "seconds" MOVE 1 TO unit-n
        WHEN "min" WHEN "mins" WHEN "minute" WHEN "minutes" MOVE 2 TO unit-n
        WHEN "hour" WHEN "hours" MOVE 3 TO unit-n
        WHEN "day" WHEN "days" MOVE 4 TO unit-n
        WHEN "week" WHEN "weeks" MOVE 5 TO unit-n
        WHEN "fortnight" WHEN "fortnights" MOVE 6 TO unit-n
        WHEN "month" WHEN "months" MOVE 7 TO unit-n
        WHEN "year" WHEN "years" MOVE 8 TO unit-n
        WHEN OTHER MOVE 0 TO unit-n
    END-EVALUATE.

ADD-UNIT.
    EVALUATE unit-n
        WHEN 1 ADD amount TO rel-s
        WHEN 2 COMPUTE rel-s = rel-s + amount * 60
        WHEN 3 COMPUTE rel-s = rel-s + amount * 3600
        WHEN 4 ADD amount TO rel-d
        WHEN 5 COMPUTE rel-d = rel-d + amount * 7
        WHEN 6 COMPUTE rel-d = rel-d + amount * 14
        WHEN 7 ADD amount TO rel-m
        WHEN 8 ADD amount TO rel-y
    END-EVALUATE.

MIDNIGHT.
    MOVE 1 TO reset-f.

ONE-ITEM.
    EVALUATE TRUE
        WHEN tt(p) = 1
            PERFORM NUMBER-ITEM
        WHEN tt(p) = 2
            PERFORM WORD-ITEM
        WHEN tw(p) = "+" OR tw(p) = "-"
            PERFORM SIGNED-ITEM
        WHEN tw(p) = ","
            ADD 1 TO p
        WHEN OTHER
            MOVE 1 TO bad
    END-EVALUATE.

*> +N unit, -N unit, or a zone +HH:MM / +HHMM after a time
SIGNED-ITEM.
    IF tw(p) = "-" MOVE -1 TO sgn ELSE MOVE 1 TO sgn END-IF
    ADD 1 TO p
    IF p > ntok OR tt(p) NOT = 1
        MOVE 1 TO bad
    ELSE
        MOVE 0 TO unit-n
        IF p < ntok AND tt(p + 1) = 2
            MOVE tw(p + 1) TO unit-w
            PERFORM UNIT-LOOKUP
        END-IF
        IF unit-n > 0
            COMPUTE amount = sgn * tv(p)
            ADD 2 TO p
            PERFORM CHECK-AGO
            PERFORM ADD-UNIT
        ELSE
            IF time-f = 1 AND tl(p) = 4
                DIVIDE tv(p) BY 100 GIVING q REMAINDER r
                COMPUTE zofs = sgn * (q * 3600 + r * 60)
                MOVE 1 TO zset
                ADD 1 TO p
            ELSE
                IF time-f = 1 AND tl(p) <= 2
                    COMPUTE zofs = tv(p) * 3600
                    ADD 1 TO p
                    IF p < ntok AND tw(p) = ":" AND tt(p + 1) = 1
                        COMPUTE zofs = zofs + tv(p + 1) * 60
                        ADD 2 TO p
                    END-IF
                    COMPUTE zofs = sgn * zofs
                    MOVE 1 TO zset
                ELSE
                    MOVE 1 TO bad
                END-IF
            END-IF
        END-IF
    END-IF.

*> "ago" turns the relative amounts given so far, and this one, around
CHECK-AGO.
    IF p <= ntok AND tw(p) = "ago"
        COMPUTE amount = 0 - amount
        COMPUTE rel-y = 0 - rel-y
        COMPUTE rel-m = 0 - rel-m
        COMPUTE rel-d = 0 - rel-d
        COMPUTE rel-s = 0 - rel-s
        ADD 1 TO p
    END-IF.

NUMBER-ITEM.
    MOVE 0 TO unit-n mon-n
    IF p < ntok AND tt(p + 1) = 2
        MOVE tw(p + 1) TO unit-w w
        PERFORM UNIT-LOOKUP
        PERFORM NAME-LOOKUP
    END-IF
    EVALUATE TRUE
        WHEN unit-n > 0
            MOVE tv(p) TO amount
            ADD 2 TO p
            PERFORM CHECK-AGO
            PERFORM ADD-UNIT
        WHEN tl(p) = 4 AND p + 4 <= ntok AND (tw(p + 1) = "-" OR tw(p + 1) = "/")
                AND tt(p + 2) = 1 AND tw(p + 3) = tw(p + 1) AND tt(p + 4) = 1
            MOVE tv(p) TO y
            MOVE tv(p + 2) TO mo
            MOVE tv(p + 4) TO d
            ADD 5 TO p
            PERFORM DATE-DONE
        WHEN p + 4 <= ntok AND tw(p + 1) = "/" AND tt(p + 2) = 1
                AND tw(p + 3) = "/" AND tt(p + 4) = 1
            MOVE tv(p) TO mo
            MOVE tv(p + 2) TO d
            MOVE tv(p + 4) TO y
            IF tl(p + 4) <= 2 PERFORM SHORT-YEAR END-IF
            ADD 5 TO p
            PERFORM DATE-DONE
        WHEN p + 4 <= ntok AND (tw(p + 1) = "-" OR tw(p + 1) = ".") AND tt(p + 2) = 1
                AND tw(p + 3) = tw(p + 1) AND tt(p + 4) = 1 AND tl(p + 4) = 4
            MOVE tv(p) TO d
            MOVE tv(p + 2) TO mo
            MOVE tv(p + 4) TO y
            ADD 5 TO p
            PERFORM DATE-DONE
        WHEN p + 2 <= ntok AND tw(p + 1) = ":" AND tt(p + 2) = 1
            PERFORM CLOCK-ITEM
        WHEN p < ntok AND (tw(p + 1) = "am" OR tw(p + 1) = "pm") AND tv(p) <= 12
            MOVE tv(p) TO hh
            MOVE 0 TO mi ss
            MOVE 1 TO time-f
            ADD 1 TO p
            PERFORM MERIDIAN
        WHEN mon-n > 0
            *> 5 March [2024]
            MOVE tv(p) TO d
            MOVE mon-n TO mo
            ADD 2 TO p
            PERFORM OPTIONAL-YEAR
            PERFORM DATE-DONE
        WHEN p < ntok AND (tw(p + 1) = "st" OR tw(p + 1) = "nd" OR tw(p + 1) = "rd"
                OR tw(p + 1) = "th") AND p + 2 <= ntok AND tt(p + 2) = 2
            MOVE tw(p + 2) TO w
            PERFORM NAME-LOOKUP
            IF mon-n = 0
                MOVE 1 TO bad
            ELSE
                MOVE tv(p) TO d
                MOVE mon-n TO mo
                ADD 3 TO p
                PERFORM OPTIONAL-YEAR
                PERFORM DATE-DONE
            END-IF
        WHEN OTHER
            MOVE 1 TO bad
    END-EVALUATE.

SHORT-YEAR.
    IF y < 70 ADD 2000 TO y ELSE ADD 1900 TO y END-IF.

OPTIONAL-YEAR.
    IF p <= ntok AND tw(p) = ","
        ADD 1 TO p
    END-IF
    IF p <= ntok AND tt(p) = 1 AND tl(p) = 4
            AND NOT (p < ntok AND tw(p + 1) = ":")
        MOVE tv(p) TO y
        ADD 1 TO p
    END-IF.

DATE-DONE.
    IF mo < 1 OR mo > 12 OR d < 0 OR d > 31 OR date-f = 1
        MOVE 1 TO bad
    END-IF
    MOVE 1 TO date-f
    PERFORM MIDNIGHT.

CLOCK-ITEM.
    MOVE tv(p) TO hh
    MOVE tv(p + 2) TO mi
    MOVE 0 TO ss
    ADD 3 TO p
    IF p < ntok AND tw(p) = ":" AND tt(p + 1) = 1
        MOVE tv(p + 1) TO ss
        ADD 2 TO p
        IF p < ntok AND tw(p) = "." AND tt(p + 1) = 1
            ADD 2 TO p
        END-IF
    END-IF
    IF hh > 24 OR mi > 59 OR ss > 60 OR time-f = 1 MOVE 1 TO bad END-IF
    MOVE 1 TO time-f
    IF p <= ntok AND (tw(p) = "am" OR tw(p) = "pm")
        PERFORM MERIDIAN
    END-IF.

MERIDIAN.
    IF hh < 1 OR hh > 12 MOVE 1 TO bad END-IF
    IF hh = 12 MOVE 0 TO hh END-IF
    IF tw(p) = "pm" ADD 12 TO hh END-IF
    ADD 1 TO p.

WORD-ITEM.
    MOVE tw(p) TO w
    PERFORM NAME-LOOKUP
    EVALUATE TRUE
        WHEN w = "now"
            ADD 1 TO p
        WHEN w = "today" OR w = "midnight"
            PERFORM MIDNIGHT
            ADD 1 TO p
        WHEN w = "noon"
            MOVE 12 TO hh
            MOVE 0 TO mi ss
            MOVE 1 TO time-f
            ADD 1 TO p
        WHEN w = "yesterday"
            PERFORM MIDNIGHT
            SUBTRACT 1 FROM rel-d
            ADD 1 TO p
        WHEN w = "tomorrow"
            PERFORM MIDNIGHT
            ADD 1 TO rel-d
            ADD 1 TO p
        WHEN w = "t" AND date-f = 1 AND p < ntok AND tt(p + 1) = 1
            ADD 1 TO p
        WHEN (w = "z" OR w = "utc" OR w = "gmt") AND (time-f = 1 OR date-f = 1)
            MOVE 1 TO zset
            MOVE 0 TO zofs
            ADD 1 TO p
        WHEN (w = "first" OR w = "last") AND p + 3 <= ntok
                AND tw(p + 1) = "day" AND tw(p + 2) = "of"
            PERFORM DAY-OF
        WHEN w = "next" OR w = "last" OR w = "previous" OR w = "this"
            PERFORM RELATIVE-WORD
        WHEN wd-n > 0
            COMPUTE want-wd = wd-n - 1
            MOVE 1 TO wd-mode
            PERFORM MIDNIGHT
            ADD 1 TO p
        WHEN mon-n > 0
            *> March [5[th]][,] [2024]
            MOVE mon-n TO mo
            ADD 1 TO p
            IF p <= ntok AND tt(p) = 1 AND tl(p) <= 2
                MOVE tv(p) TO d
                ADD 1 TO p
                IF p <= ntok AND (tw(p) = "st" OR tw(p) = "nd" OR tw(p) = "rd" OR tw(p) = "th")
                    ADD 1 TO p
                END-IF
                PERFORM OPTIONAL-YEAR
            ELSE
                IF p <= ntok AND tt(p) = 1 AND tl(p) = 4
                    MOVE 1 TO d
                    PERFORM OPTIONAL-YEAR
                END-IF
            END-IF
            PERFORM DATE-DONE
        WHEN OTHER
            MOVE 1 TO bad
    END-EVALUATE.

*> first|last day of this|next|last|previous month
DAY-OF.
    IF w = "first" MOVE 1 TO edge-f ELSE MOVE 2 TO edge-f END-IF
    ADD 3 TO p
    EVALUATE TRUE
        WHEN tw(p) = "next" AND p < ntok AND tw(p + 1) = "month"
            ADD 1 TO rel-m
            ADD 2 TO p
        WHEN (tw(p) = "last" OR tw(p) = "previous") AND p < ntok AND tw(p + 1) = "month"
            SUBTRACT 1 FROM rel-m
            ADD 2 TO p
        WHEN tw(p) = "this" AND p < ntok AND tw(p + 1) = "month"
            ADD 2 TO p
        WHEN OTHER
            MOVE tw(p) TO w
            PERFORM NAME-LOOKUP
            IF mon-n > 0
                MOVE mon-n TO mo
                MOVE 1 TO d
                ADD 1 TO p
                PERFORM OPTIONAL-YEAR
                PERFORM DATE-DONE
            ELSE
                MOVE 1 TO bad
            END-IF
    END-EVALUATE.

RELATIVE-WORD.
    MOVE 0 TO amount
    IF w = "next" MOVE 1 TO amount END-IF
    IF w = "last" OR w = "previous" MOVE -1 TO amount END-IF
    ADD 1 TO p
    IF p > ntok
        MOVE 1 TO bad
    ELSE
        MOVE tw(p) TO unit-w w
        PERFORM UNIT-LOOKUP
        PERFORM NAME-LOOKUP
        EVALUATE TRUE
            WHEN unit-n = 5
                *> "next week" is a day of that week (Monday unless named)
                PERFORM ADD-UNIT
                MOVE 1 TO week-f
            WHEN unit-n > 0
                PERFORM ADD-UNIT
            WHEN wd-n > 0
                COMPUTE want-wd = wd-n - 1
                PERFORM MIDNIGHT
                EVALUATE TRUE
                    WHEN amount > 0 MOVE 2 TO wd-mode
                    WHEN amount < 0 MOVE 3 TO wd-mode
                    WHEN OTHER MOVE 1 TO wd-mode
                END-EVALUATE
            WHEN OTHER
                MOVE 1 TO bad
        END-EVALUATE
        ADD 1 TO p
    END-IF.

APPLY.
    IF reset-f = 1 AND time-f = 0
        MOVE 0 TO hh mi ss
    END-IF
    ADD rel-y TO y
    ADD rel-m TO mo
    IF edge-f = 1 MOVE 1 TO d END-IF
    IF edge-f = 2
        ADD 1 TO mo
        MOVE 0 TO d
    END-IF
    CALL "civ_days" USING y mo d days
    ADD rel-d TO days
    IF week-f = 1
        COMPUTE q = days + 3
        CALL "fdiv" USING q n7 r wd
        SUBTRACT wd FROM days
        IF wd-mode > 0
            COMPUTE q = want-wd + 6
            CALL "fdiv" USING q n7 r wd
            ADD wd TO days
        END-IF
        MOVE 0 TO wd-mode
    END-IF
    *> weekday: 1 the next one, today included; 2 after today; 3 before today
    IF wd-mode > 0
        COMPUTE q = days + 4
        CALL "fdiv" USING q n7 r wd
        COMPUTE q = want-wd - wd
        CALL "fdiv" USING q n7 r wd
        IF wd-mode = 2 AND wd = 0 MOVE 7 TO wd END-IF
        IF wd-mode = 3
            SUBTRACT 7 FROM wd
        END-IF
        ADD wd TO days
    END-IF
    COMPUTE loc = days * 86400 + hh * 3600 + mi * 60 + ss
    IF zset = 1
        COMPUTE ts = loc - zofs + rel-s
    ELSE
        CALL "tz_local" USING loc ts
        ADD rel-s TO ts
    END-IF.
END PROGRAM bi_strtotime.
