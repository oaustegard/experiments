>>SOURCE FORMAT IS FREE
*> substr_replace(string|array, replace, start, length = null)
*> An array subject is handled element by element; array replace, start and
*> length take their k-th live element for the k-th subject element (a missing
*> replace is "", a missing length keeps the rest of the string).
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_substr_replace.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sj==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rr==.
COPY "cell.cpy" REPLACING ==:X:== BY ==pk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
01 ok     BINARY-LONG.
01 sh     BINARY-LONG.
01 ih     BINARY-LONG.
01 pkh     BINARY-LONG.
01 slot   BINARY-LONG.
01 i      BINARY-LONG.
01 pix     BINARY-LONG.
01 pcnt   BINARY-LONG.
01 found  BINARY-LONG.
01 ord    BINARY-LONG.
01 pk-n   BINARY-LONG.
01 pk-ord BINARY-LONG.
01 has-len BINARY-LONG.
01 l      BINARY-DOUBLE SIGNED.
01 st     BINARY-DOUBLE SIGNED.
01 ln     BINARY-DOUBLE SIGNED.
01 stv    BINARY-DOUBLE SIGNED.
01 lnv    BINARY-DOUBLE SIGNED.
01 rlen   BINARY-DOUBLE SIGNED.
01 tail   BINARY-DOUBLE SIGNED.
01 src    BINARY-DOUBLE SIGNED.
01 total  BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL three-n four-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n sj
    IF sj-t = T-ARRAY
        MOVE sj-h TO sh
        CALL "arr_alloc" USING ih
        MOVE 0 TO ord
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(sh)
            COMPUTE slot = a-base(sh) + i
            IF e-kt(slot) NOT = 0
                CALL "arr_key" USING slot kc
                CALL "val_deref" USING e-val(slot) sv
                PERFORM COMPUTE-ONE
                CALL "arr_set" USING ih kc rr
                ADD 1 TO ord
            END-IF
        END-PERFORM
        MOVE T-ARRAY TO R-T
        MOVE ih TO R-H
        MOVE 0 TO R-I
    ELSE
        MOVE sj TO sv
        MOVE 0 TO ord
        PERFORM COMPUTE-ONE
        MOVE rr-t TO R-T
        MOVE rr-h TO R-H
        MOVE rr-i TO R-I
    END-IF
    GOBACK.

*> sv: the subject (converted to string here), ord: its ordinal.
*> Result in rr.
COMPUTE-ONE.
    IF sv-t NOT = T-STRING
        CALL "val_str" USING sv sv
    END-IF
    MOVE sv-i TO l
    MOVE two-n TO pk-n
    MOVE ord TO pk-ord
    PERFORM PICK-ELEM
    MOVE pk TO rv
    IF rv-t NOT = T-STRING
        CALL "val_str" USING rv rv
    END-IF
    MOVE three-n TO pk-n
    MOVE ord TO pk-ord
    PERFORM PICK-ELEM
    CALL "val_int" USING pk stv
    MOVE stv TO st
    MOVE four-n TO pk-n
    MOVE ord TO pk-ord
    PERFORM PICK-ELEM
    IF pk-t = T-NULL
        MOVE 0 TO has-len
    ELSE
        MOVE 1 TO has-len
        CALL "val_int" USING pk lnv
    END-IF
    IF st < 0
        ADD l TO st
        IF st < 0 MOVE 0 TO st END-IF
    END-IF
    IF st > l MOVE l TO st END-IF
    IF has-len = 0
        COMPUTE ln = l - st
    ELSE
        MOVE lnv TO ln
        IF ln < 0
            ADD l TO ln
            SUBTRACT st FROM ln
            IF ln < 0 MOVE 0 TO ln END-IF
        END-IF
        IF ln > l - st COMPUTE ln = l - st END-IF
    END-IF
    COMPUTE rlen = rv-i
    COMPUTE tail = l - st - ln
    MOVE g-htop TO rr-h
    IF st > 0
        MOVE g-heap(sv-h:st) TO g-heap(g-htop:st)
        ADD st TO g-htop
    END-IF
    IF rlen > 0
        MOVE g-heap(rv-h:rlen) TO g-heap(g-htop:rlen)
        ADD rlen TO g-htop
    END-IF
    IF tail > 0
        COMPUTE src = sv-h + st + ln
        MOVE g-heap(src:tail) TO g-heap(g-htop:tail)
        ADD tail TO g-htop
    END-IF
    COMPUTE total = st + rlen + tail
    MOVE T-STRING TO rr-t
    MOVE total TO rr-i
    EXIT.

*> pk-n: argument number, pk-ord: ordinal. Result in pk: the argument itself,
*> or for an array argument its pk-ord-th live element (null if none).
PICK-ELEM.
    CALL "bi_arg" USING BI-CALL pk-n pk
    IF pk-t = T-ARRAY
        MOVE pk-h TO pkh
        MOVE 0 TO pcnt
        MOVE 0 TO found
        PERFORM VARYING pix FROM 0 BY 1 UNTIL pix >= a-used(pkh) OR found = 1
            COMPUTE slot = a-base(pkh) + pix
            IF e-kt(slot) NOT = 0
                IF pcnt = pk-ord
                    CALL "val_deref" USING e-val(slot) pk
                    MOVE 1 TO found
                END-IF
                ADD 1 TO pcnt
            END-IF
        END-PERFORM
        IF found = 0
            MOVE T-NULL TO pk-t
            MOVE 0 TO pk-h
            MOVE 0 TO pk-i
        END-IF
    END-IF
    EXIT.
END PROGRAM bi_substr_replace.
