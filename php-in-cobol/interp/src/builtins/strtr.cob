>>SOURCE FORMAT IS FREE
*> strtr(string, from, to): maps each byte of from to the byte at the same
*> place in to. strtr(string, pairs): replaces the longest key found at each
*> position with its value; keys are not rescanned.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strtr.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==fc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==tc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 slot  BINARY-LONG.
01 i     BINARY-LONG.
01 j     BINARY-LONG.
01 np    BINARY-LONG.
01 p     BINARY-LONG.
01 bp    BINARY-LONG.
01 best  BINARY-LONG.
01 lf    BINARY-LONG.
01 lt    BINARY-LONG.
01 lm    BINARY-LONG.
01 o     BINARY-LONG.
01 pk-h  BINARY-LONG OCCURS 512.
01 pk-i  BINARY-LONG OCCURS 512.
01 pk-vh BINARY-LONG OCCURS 512.
01 pk-vi BINARY-LONG OCCURS 512.
01 mp    PIC X OCCURS 256.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n sc
    IF BI-ARGC = 2
        *> pairs form: the second argument is the array
        CALL "bi_array_arg" USING BI-CALL two-n h ok
        IF ok = 0 GOBACK END-IF
        MOVE 0 TO np
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
            COMPUTE slot = a-base(h) + i
            IF e-kt(slot) NOT = 0
                CALL "arr_key" USING slot kc
                IF kc-t = T-INT
                    CALL "val_str" USING kc kc
                END-IF
                IF kc-i > 0
                    CALL "val_deref" USING e-val(slot) vc
                    CALL "val_str" USING vc vc
                    IF np >= 512
                        CALL "unsupported" USING "strtr with more than 512 pairs\"
                        GOBACK
                    END-IF
                    ADD 1 TO np
                    MOVE kc-h TO pk-h(np)
                    MOVE kc-i TO pk-i(np)
                    MOVE vc-h TO pk-vh(np)
                    MOVE vc-i TO pk-vi(np)
                END-IF
            END-IF
        END-PERFORM
        MOVE g-htop TO o
        MOVE 1 TO i
        PERFORM UNTIL i > sc-i
            MOVE 0 TO best
            MOVE 0 TO bp
            PERFORM VARYING p FROM 1 BY 1 UNTIL p > np
                IF pk-i(p) > best AND pk-i(p) <= sc-i - i + 1
                    IF g-heap(sc-h + i - 1:pk-i(p)) = g-heap(pk-h(p):pk-i(p))
                        MOVE pk-i(p) TO best
                        MOVE p TO bp
                    END-IF
                END-IF
            END-PERFORM
            IF bp > 0
                IF pk-vi(bp) > 0
                    MOVE g-heap(pk-vh(bp):pk-vi(bp)) TO g-heap(g-htop:pk-vi(bp))
                    ADD pk-vi(bp) TO g-htop
                END-IF
                ADD best TO i
            ELSE
                MOVE g-heap(sc-h + i - 1:1) TO g-heap(g-htop:1)
                ADD 1 TO g-htop
                ADD 1 TO i
            END-IF
        END-PERFORM
    ELSE
        *> character form: map each byte of from to the byte of to at the same place
        CALL "bi_str" USING BI-CALL two-n fc
        CALL "bi_str" USING BI-CALL three-n tc
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > 256
            MOVE FUNCTION CHAR(i) TO mp(i)
        END-PERFORM
        MOVE fc-i TO lf
        MOVE tc-i TO lt
        MOVE lf TO lm
        IF lt < lm MOVE lt TO lm END-IF
        PERFORM VARYING j FROM 1 BY 1 UNTIL j > lm
            MOVE g-heap(tc-h + j - 1:1) TO mp(FUNCTION ORD(g-heap(fc-h + j - 1:1)))
        END-PERFORM
        MOVE g-htop TO o
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= sc-i
            MOVE mp(FUNCTION ORD(g-heap(sc-h + i:1))) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-PERFORM
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_strtr.
