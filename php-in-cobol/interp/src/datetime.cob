>>SOURCE FORMAT IS FREE
*> DateTime from a string. Accepted forms: "YYYY-MM-DD", optionally followed by
*> a space or T, a time "HH:MM" or "HH:MM:SS" with optional ".fraction", and a
*> zone: GMT, UTC, Z or +HH[:MM] / -HH[:MM]. With no zone the default zone must
*> be UTC or GMT: there is no zone database. Anything else gives ok = 0.

*> dt_parse cell ts ok: timestamp of the string in cell; ok = 1 when parsed
IDENTIFICATION DIVISION.
PROGRAM-ID. dt_parse.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 sb      PIC X(80).
01 tzu     PIC X(64).
01 n       BINARY-LONG.
01 ps     BINARY-LONG.
01 bad     BINARY-LONG.
01 nd      BINARY-LONG.
01 k       BINARY-LONG.
01 nf      BINARY-LONG.
01 num     BINARY-LONG.
01 dig     PIC 9.
01 want-ch PIC X.
01 yy      BINARY-LONG.
01 mo      BINARY-LONG.
01 dd      BINARY-LONG.
01 hh      BINARY-LONG.
01 mi      BINARY-LONG.
01 ss      BINARY-LONG.
01 oh      BINARY-LONG.
01 om      BINARY-LONG.
01 sg      BINARY-LONG.
01 ofs     BINARY-LONG.
01 zset    BINARY-LONG.
01 dim     BINARY-LONG.
01 y1      BINARY-DOUBLE SIGNED.
01 era     BINARY-DOUBLE SIGNED.
01 yoe     BINARY-DOUBLE SIGNED.
01 mp      BINARY-DOUBLE SIGNED.
01 doy     BINARY-DOUBLE SIGNED.
01 doe     BINARY-DOUBLE SIGNED.
01 days    BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
01 p-cell.
   05 p-t BINARY-LONG.
   05 p-h BINARY-LONG.
   05 p-i BINARY-DOUBLE SIGNED.
01 p-ts BINARY-DOUBLE SIGNED.
01 p-ok BINARY-LONG.
PROCEDURE DIVISION USING p-cell p-ts p-ok.
    MOVE 0 TO p-ok p-ts bad zset ofs
    IF p-t NOT = T-STRING GOBACK END-IF
    IF p-i < 1 OR p-i > 64 GOBACK END-IF
    MOVE p-i TO n
    MOVE SPACES TO sb
    MOVE g-heap(p-h:n) TO sb(1:n)
    MOVE 1 TO ps

    MOVE 4 TO nd
    PERFORM READ-NUM
    MOVE num TO yy
    MOVE "-" TO want-ch
    PERFORM EXPECT-CH
    MOVE 2 TO nd
    PERFORM READ-NUM
    MOVE num TO mo
    MOVE "-" TO want-ch
    PERFORM EXPECT-CH
    MOVE 2 TO nd
    PERFORM READ-NUM
    MOVE num TO dd

    MOVE 0 TO hh mi ss
    IF bad = 0 AND ps <= n
            AND (sb(ps:1) = "T" OR (sb(ps:1) = " " AND sb(ps + 1:1) >= "0" AND sb(ps + 1:1) <= "9"))
        ADD 1 TO ps
        MOVE 2 TO nd
        PERFORM READ-NUM
        MOVE num TO hh
        MOVE ":" TO want-ch
        PERFORM EXPECT-CH
        MOVE 2 TO nd
        PERFORM READ-NUM
        MOVE num TO mi
        IF bad = 0 AND ps <= n AND sb(ps:1) = ":"
            ADD 1 TO ps
            MOVE 2 TO nd
            PERFORM READ-NUM
            MOVE num TO ss
        END-IF
        IF bad = 0 AND ps <= n AND sb(ps:1) = "."
            ADD 1 TO ps
            MOVE 0 TO nf
            PERFORM UNTIL ps > n OR sb(ps:1) < "0" OR sb(ps:1) > "9"
                ADD 1 TO ps
                ADD 1 TO nf
            END-PERFORM
            IF nf = 0 MOVE 1 TO bad END-IF
        END-IF
    END-IF

    IF bad = 0
        PERFORM UNTIL ps > n OR sb(ps:1) NOT = " "
            ADD 1 TO ps
        END-PERFORM
    END-IF
    IF bad = 0 AND ps <= n
        MOVE 1 TO zset
        EVALUATE TRUE
            WHEN sb(ps:3) = "GMT" OR sb(ps:3) = "UTC"
                ADD 3 TO ps
            WHEN sb(ps:1) = "Z"
                ADD 1 TO ps
            WHEN sb(ps:1) = "+" OR sb(ps:1) = "-"
                IF sb(ps:1) = "-" MOVE -1 TO sg ELSE MOVE 1 TO sg END-IF
                ADD 1 TO ps
                MOVE 2 TO nd
                PERFORM READ-NUM
                MOVE num TO oh
                IF bad = 0 AND ps <= n AND sb(ps:1) = ":"
                    ADD 1 TO ps
                END-IF
                MOVE 2 TO nd
                PERFORM READ-NUM
                MOVE num TO om
                IF oh > 23 OR om > 59 MOVE 1 TO bad END-IF
                COMPUTE ofs = sg * (oh * 3600 + om * 60)
            WHEN OTHER
                MOVE 1 TO bad
        END-EVALUATE
    END-IF
    IF bad = 0 AND ps <= n
        MOVE 1 TO bad
    END-IF

    *> no zone in the string: the default zone decides, and only UTC is known
    IF bad = 0 AND zset = 0 AND g-tz-len > 0
        MOVE FUNCTION UPPER-CASE(g-tz(1:g-tz-len)) TO tzu
        IF tzu NOT = "UTC" AND tzu NOT = "GMT"
            MOVE 1 TO bad
        END-IF
    END-IF

    IF mo < 1 OR mo > 12 OR hh > 23 OR mi > 59 OR ss > 59
        MOVE 1 TO bad
    END-IF
    IF bad = 0
        MOVE 31 TO dim
        EVALUATE mo
            WHEN 2
                IF FUNCTION MOD(yy, 4) = 0
                        AND (FUNCTION MOD(yy, 100) NOT = 0 OR FUNCTION MOD(yy, 400) = 0)
                    MOVE 29 TO dim
                ELSE
                    MOVE 28 TO dim
                END-IF
            WHEN 4 WHEN 6 WHEN 9 WHEN 11
                MOVE 30 TO dim
        END-EVALUATE
        IF dd < 1 OR dd > dim MOVE 1 TO bad END-IF
    END-IF

    IF bad = 0
        *> days since 1970-01-01 (proleptic Gregorian, civil-from-days inverse)
        COMPUTE y1 = yy
        IF mo <= 2 SUBTRACT 1 FROM y1 END-IF
        COMPUTE era = FUNCTION INTEGER(y1 / 400)
        COMPUTE yoe = y1 - era * 400
        IF mo > 2
            COMPUTE mp = mo - 3
        ELSE
            COMPUTE mp = mo + 9
        END-IF
        COMPUTE doy = FUNCTION INTEGER((153 * mp + 2) / 5) + dd - 1
        COMPUTE doe = yoe * 365 + FUNCTION INTEGER(yoe / 4)
            - FUNCTION INTEGER(yoe / 100) + doy
        COMPUTE days = era * 146097 + doe - 719468
        COMPUTE p-ts = days * 86400 + hh * 3600 + mi * 60 + ss - ofs
        MOVE 1 TO p-ok
    END-IF
    GOBACK.

*> READ-NUM: nd digits at ps into num; ps moves past them
READ-NUM.
    MOVE 0 TO num
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > nd
        IF bad = 0
            IF sb(ps:1) >= "0" AND sb(ps:1) <= "9"
                MOVE sb(ps:1) TO dig
                COMPUTE num = num * 10 + dig
            ELSE
                MOVE 1 TO bad
            END-IF
            ADD 1 TO ps
        END-IF
    END-PERFORM.

EXPECT-CH.
    IF bad = 0
        IF sb(ps:1) = want-ch
            ADD 1 TO ps
        ELSE
            MOVE 1 TO bad
        END-IF
    END-IF.
END PROGRAM dt_parse.
