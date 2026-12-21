>>SOURCE FORMAT IS FREE
*> sscanf(string, format, &...vars): supports %s %d %n %% with optional
*> *, width and N$ positions; whitespace in the format skips input whitespace.
*> Without variables it returns an array (one slot per conversion, NULL when
*> not matched); with variables it stores into them and returns the count.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_sscanf.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
01 rv-tab.
   05 rv OCCURS 64 TIMES.
      10 rv-t BINARY-LONG.
      10 rv-h BINARY-LONG.
      10 rv-i BINARY-DOUBLE SIGNED.
01 sv-t BINARY-LONG.
01 sv-h BINARY-LONG.
01 sv-i BINARY-DOUBLE SIGNED.
01 two-n BINARY-LONG VALUE 2.
01 one-n BINARY-LONG VALUE 1.
01 neg1  BINARY-LONG VALUE -1.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
01 oh    BINARY-LONG.
01 il    BINARY-LONG.
01 fl    BINARY-LONG.
01 ip    BINARY-LONG.
01 fp    BINARY-LONG.
01 stp   BINARY-LONG.
01 nconv BINARY-LONG.
01 maxslot BINARY-LONG.
01 slot  BINARY-LONG.
01 posn  BINARY-LONG.
01 wid   BINARY-LONG.
01 sup   BINARY-LONG.
01 num   BINARY-LONG.
01 ndig  BINARY-LONG.
01 dg    BINARY-LONG.
01 kk    BINARY-LONG.
01 cnt   BINARY-LONG.
01 stt   BINARY-LONG.
01 neg   BINARY-LONG.
01 nws   BINARY-LONG.
01 acc   BINARY-DOUBLE SIGNED.
01 chx   PIC X.
01 cin   PIC X.
01 hv    BINARY-LONG.
01 argn  BINARY-LONG.
01 ai    BINARY-LONG.
01 bxn   BINARY-LONG.
01 flen  BINARY-LONG.
01 fdn   BINARY-LONG.
01 fmark BINARY-LONG.
01 fbuf  PIC X(400).
01 fbits BINARY-DOUBLE UNSIGNED.
01 fbits-s REDEFINES fbits BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        *> parameters 3 and up are by reference (bits 2..30)
        MOVE 2147483644 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL two-n neg1 ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n f
    MOVE s-i TO il
    MOVE f-i TO fl
    MOVE 0 TO nconv maxslot stp
    PERFORM VARYING kk FROM 1 BY 1 UNTIL kk > 64
        MOVE T-NULL TO rv-t(kk)
        MOVE 0 TO rv-h(kk)
        MOVE 0 TO rv-i(kk)
    END-PERFORM
    MOVE 1 TO ip
    MOVE 1 TO fp
    PERFORM UNTIL fp > fl
        MOVE g-heap(f-h + fp - 1:1) TO chx
        EVALUATE TRUE
            WHEN chx = SPACE OR chx = X'09' OR chx = X'0A'
                 OR chx = X'0D' OR chx = X'0B' OR chx = X'0C'
                IF stp = 0 PERFORM SKIP-WS END-IF
                ADD 1 TO fp
            WHEN chx NOT = "%"
                IF stp = 0
                    IF ip > il
                        MOVE 1 TO stp
                    ELSE
                        MOVE g-heap(s-h + ip - 1:1) TO cin
                        IF cin = chx
                            ADD 1 TO ip
                        ELSE
                            MOVE 1 TO stp
                        END-IF
                    END-IF
                END-IF
                ADD 1 TO fp
            WHEN OTHER
                PERFORM DO-CONV
        END-EVALUATE
    END-PERFORM

    IF BI-ARGC > 2 AND BI-ARGC - 2 > nconv
        CALL "rt_throw" USING "ValueError\"
            "Variable is not assigned by any conversion specifiers\"
        GOBACK
    END-IF

    IF BI-ARGC > 2
        MOVE 0 TO cnt
        PERFORM VARYING argn FROM 3 BY 1 UNTIL argn > BI-ARGC
            COMPUTE ai = BI-BASE + argn - 1
            COMPUTE kk = argn - 2
            IF kk <= 64 AND sk-t(ai) = T-REF AND rv-t(kk) NOT = T-NULL
                MOVE sk-h(ai) TO bxn
                MOVE rv-t(kk) TO cv-t
                MOVE rv-h(kk) TO cv-h
                MOVE rv-i(kk) TO cv-i
                MOVE cv TO g-box(bxn)
                ADD 1 TO cnt
            END-IF
        END-PERFORM
        MOVE T-INT TO R-T
        MOVE 0 TO R-H
        MOVE cnt TO R-I
        GOBACK
    END-IF

    CALL "arr_alloc" USING oh
    PERFORM VARYING kk FROM 1 BY 1 UNTIL kk > maxslot
        MOVE rv-t(kk) TO cv-t
        MOVE rv-h(kk) TO cv-h
        MOVE rv-i(kk) TO cv-i
        CALL "arr_append" USING oh cv st
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE oh TO R-H
    MOVE 0 TO R-I
    GOBACK.

*> skip input whitespace at ip
SKIP-WS.
    MOVE 1 TO nws
    PERFORM UNTIL ip > il OR nws = 0
        MOVE g-heap(s-h + ip - 1:1) TO cin
        PERFORM ISWS
        IF nws = 1
            ADD 1 TO ip
        END-IF
    END-PERFORM.

*> nws = 1 when cin is white space, else 0
ISWS.
    MOVE 0 TO nws
    IF cin = SPACE OR cin = X'09' OR cin = X'0A'
       OR cin = X'0D' OR cin = X'0B' OR cin = X'0C'
        MOVE 1 TO nws
    END-IF.

*> read a run of decimal digits at fp of the format into num (ndig digits)
READ-NUM.
    MOVE 0 TO num
    MOVE 0 TO ndig
    MOVE 1 TO dg
    PERFORM UNTIL fp > fl OR dg = 0
        MOVE g-heap(f-h + fp - 1:1) TO chx
        IF chx >= "0" AND chx <= "9"
            COMPUTE num = num * 10 + FUNCTION ORD(chx) - 49
            ADD 1 TO fp
            ADD 1 TO ndig
        ELSE
            MOVE 0 TO dg
        END-IF
    END-PERFORM.

*> one conversion specification, fp at the character after '%'
DO-CONV.
    ADD 1 TO fp
    IF fp > fl
        EXIT PARAGRAPH
    END-IF
    MOVE g-heap(f-h + fp - 1:1) TO chx
    IF chx = "%"
        ADD 1 TO fp
        IF stp = 0
            IF ip > il
                MOVE 1 TO stp
            ELSE
                MOVE g-heap(s-h + ip - 1:1) TO cin
                IF cin = "%"
                    ADD 1 TO ip
                ELSE
                    MOVE 1 TO stp
                END-IF
            END-IF
        END-IF
        EXIT PARAGRAPH
    END-IF
    MOVE 0 TO sup posn wid
    IF chx = "*"
        MOVE 1 TO sup
        ADD 1 TO fp
        IF fp > fl
            EXIT PARAGRAPH
        END-IF
        MOVE g-heap(f-h + fp - 1:1) TO chx
    END-IF
    PERFORM READ-NUM
    IF ndig > 0 AND fp <= fl
        MOVE g-heap(f-h + fp - 1:1) TO chx
        IF chx = "$"
            MOVE num TO posn
            ADD 1 TO fp
            PERFORM READ-NUM
        END-IF
    END-IF
    IF ndig > 0
        MOVE num TO wid
    END-IF
    IF fp > fl
        EXIT PARAGRAPH
    END-IF
    MOVE g-heap(f-h + fp - 1:1) TO chx
    ADD 1 TO fp
    ADD 1 TO nconv
    IF posn > 0
        MOVE posn TO slot
    ELSE
        MOVE nconv TO slot
    END-IF
    IF slot > maxslot AND slot <= 64
        MOVE slot TO maxslot
    END-IF
    IF stp = 0
        PERFORM CONV-VALUE
    END-IF.

*> match the input for conversion chx and store the value
CONV-VALUE.
    EVALUATE chx
        WHEN "s"
            PERFORM SKIP-WS
            IF ip > il
                MOVE 1 TO stp
            ELSE
                MOVE ip TO stt
                PERFORM UNTIL ip > il
                    MOVE g-heap(s-h + ip - 1:1) TO cin
                    PERFORM ISWS
                    IF nws = 1 OR (wid > 0 AND ip - stt >= wid)
                        EXIT PERFORM
                    END-IF
                    ADD 1 TO ip
                END-PERFORM
                IF ip = stt
                    MOVE 1 TO stp
                ELSE
                    MOVE T-STRING TO sv-t
                    COMPUTE sv-h = s-h + stt - 1
                    COMPUTE sv-i = ip - stt
                    PERFORM STORE-VAL
                END-IF
            END-IF
        WHEN "c"
            *> no whitespace skipping; width (default 1) characters
            IF ip > il
                MOVE 1 TO stp
            ELSE
                MOVE 1 TO cnt
                IF wid > 0
                    MOVE wid TO cnt
                END-IF
                IF ip + cnt - 1 > il
                    COMPUTE cnt = il - ip + 1
                END-IF
                MOVE T-STRING TO sv-t
                COMPUTE sv-h = s-h + ip - 1
                MOVE cnt TO sv-i
                ADD cnt TO ip
                PERFORM STORE-VAL
            END-IF
        WHEN "d"
            PERFORM SKIP-WS
            IF ip > il
                MOVE 1 TO stp
            ELSE
                MOVE 0 TO neg cnt
                MOVE 0 TO acc
                MOVE g-heap(s-h + ip - 1:1) TO cin
                IF cin = "-"
                    MOVE 1 TO neg
                    ADD 1 TO ip
                ELSE
                    IF cin = "+"
                        ADD 1 TO ip
                    END-IF
                END-IF
                PERFORM UNTIL ip > il OR (wid > 0 AND cnt >= wid)
                    MOVE g-heap(s-h + ip - 1:1) TO cin
                    IF cin >= "0" AND cin <= "9"
                        COMPUTE acc = acc * 10 + FUNCTION ORD(cin) - 49
                        ADD 1 TO ip
                        ADD 1 TO cnt
                    ELSE
                        EXIT PERFORM
                    END-IF
                END-PERFORM
                IF cnt = 0
                    MOVE 1 TO stp
                ELSE
                    IF neg = 1
                        COMPUTE acc = 0 - acc
                    END-IF
                    MOVE T-INT TO sv-t
                    MOVE 0 TO sv-h
                    MOVE acc TO sv-i
                    PERFORM STORE-VAL
                END-IF
            END-IF
        WHEN "x"
        WHEN "X"
            PERFORM SKIP-WS
            IF ip > il
                MOVE 1 TO stp
            ELSE
                MOVE 0 TO neg cnt
                MOVE 0 TO acc
                MOVE g-heap(s-h + ip - 1:1) TO cin
                IF cin = "-"
                    MOVE 1 TO neg
                    ADD 1 TO ip
                ELSE
                    IF cin = "+"
                        ADD 1 TO ip
                    END-IF
                END-IF
                PERFORM UNTIL ip > il OR (wid > 0 AND cnt >= wid)
                    MOVE g-heap(s-h + ip - 1:1) TO cin
                    IF cin >= "0" AND cin <= "9"
                        COMPUTE hv = FUNCTION ORD(cin) - 49
                        COMPUTE acc = acc * 16 + hv
                        ADD 1 TO ip
                        ADD 1 TO cnt
                    ELSE IF cin >= "a" AND cin <= "f"
                        COMPUTE hv = FUNCTION ORD(cin) - 88
                        COMPUTE acc = acc * 16 + hv
                        ADD 1 TO ip
                        ADD 1 TO cnt
                    ELSE IF cin >= "A" AND cin <= "F"
                        COMPUTE hv = FUNCTION ORD(cin) - 56
                        COMPUTE acc = acc * 16 + hv
                        ADD 1 TO ip
                        ADD 1 TO cnt
                    ELSE
                        EXIT PERFORM
                    END-IF
                    END-IF
                    END-IF
                END-PERFORM
                IF cnt = 0
                    MOVE 1 TO stp
                ELSE
                    IF neg = 1
                        COMPUTE acc = 0 - acc
                    END-IF
                    MOVE T-INT TO sv-t
                    MOVE 0 TO sv-h
                    MOVE acc TO sv-i
                    PERFORM STORE-VAL
                END-IF
            END-IF
        WHEN "f"
        WHEN "e"
        WHEN "E"
        WHEN "g"
            PERFORM SKIP-WS
            IF ip > il
                MOVE 1 TO stp
            ELSE
                MOVE ip TO stt
                MOVE 0 TO fdn
                MOVE g-heap(s-h + ip - 1:1) TO cin
                IF cin = "-" OR cin = "+"
                    ADD 1 TO ip
                END-IF
                PERFORM FLOAT-DIGITS
                ADD cnt TO fdn
                IF ip <= il
                    MOVE g-heap(s-h + ip - 1:1) TO cin
                    IF cin = "."
                        ADD 1 TO ip
                        PERFORM FLOAT-DIGITS
                        ADD cnt TO fdn
                    END-IF
                END-IF
                IF fdn = 0
                    MOVE 1 TO stp
                ELSE
                    IF ip <= il
                        MOVE g-heap(s-h + ip - 1:1) TO cin
                        IF cin = "e" OR cin = "E"
                            MOVE ip TO fmark
                            ADD 1 TO ip
                            IF ip <= il
                                MOVE g-heap(s-h + ip - 1:1) TO cin
                                IF cin = "-" OR cin = "+"
                                    ADD 1 TO ip
                                END-IF
                            END-IF
                            PERFORM FLOAT-DIGITS
                            IF cnt = 0
                                MOVE fmark TO ip
                            END-IF
                        END-IF
                    END-IF
                    COMPUTE flen = ip - stt
                    IF flen > 400
                        MOVE 400 TO flen
                    END-IF
                    MOVE SPACES TO fbuf
                    MOVE g-heap(s-h + stt - 1:flen) TO fbuf(1:flen)
                    CALL "fp_parse" USING fbuf flen fbits
                    MOVE T-FLOAT TO sv-t
                    MOVE 0 TO sv-h
                    MOVE fbits-s TO sv-i
                    PERFORM STORE-VAL
                END-IF
            END-IF
        WHEN "n"
            MOVE T-INT TO sv-t
            MOVE 0 TO sv-h
            COMPUTE sv-i = ip - 1
            PERFORM STORE-VAL
        WHEN OTHER
            MOVE 1 TO stp
    END-EVALUATE.

*> count decimal digits at ip (advances ip), result in cnt
FLOAT-DIGITS.
    MOVE 0 TO cnt
    PERFORM UNTIL ip > il
        MOVE g-heap(s-h + ip - 1:1) TO cin
        IF cin >= "0" AND cin <= "9"
            ADD 1 TO ip
            ADD 1 TO cnt
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM.

*> keep the value for conversion slot (unless suppressed with *)
STORE-VAL.
    IF sup = 0 AND slot >= 1 AND slot <= 64
        MOVE sv-t TO rv-t(slot)
        MOVE sv-h TO rv-h(slot)
        MOVE sv-i TO rv-i(slot)
    END-IF.

END PROGRAM bi_sscanf.
