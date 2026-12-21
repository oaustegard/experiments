IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_ireplace.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==t==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==tstr==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cur==.
COPY "cell.cpy" REPLACING ==:X:== BY ==sc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==rc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==el==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
01 cnt-all BINARY-LONG.
01 bxn    BINARY-LONG.
01 ai     BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 l     BINARY-LONG.
01 m     BINARY-LONG.
01 n     BINARY-LONG.
01 p     BINARY-LONG.
01 fi    BINARY-LONG.
01 fs    BINARY-LONG.
01 tk    BINARY-LONG.
01 ts    BINARY-LONG.
01 si    BINARY-LONG.
01 slot  BINARY-LONG.
01 found BINARY-LONG.
01 sub-h BINARY-LONG.
01 out-h BINARY-LONG.
01 buf   PIC X(4194304).
01 lowbuf PIC X(4194304).
01 lowsc PIC X(4194304).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1
        MOVE 8 TO BI-REFMASK
        GOBACK
    END-IF
    CALL "bi_argc" USING BI-CALL three-n four-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO cnt-all
    CALL "bi_arg" USING BI-CALL one-n f
    CALL "bi_arg" USING BI-CALL two-n t
    CALL "bi_arg" USING BI-CALL three-n s
    IF t-t NOT = T-ARRAY
        MOVE t TO tstr
        IF tstr-t NOT = T-STRING
            CALL "val_str" USING tstr tstr
        END-IF
    END-IF
    IF s-t = T-ARRAY
        PERFORM SUBJECT-ARRAY
        MOVE T-ARRAY TO R-T
        MOVE out-h TO R-H
    ELSE
        MOVE s TO cur
        IF cur-t NOT = T-STRING
            CALL "val_str" USING cur cur
        END-IF
        PERFORM REPLACE-ALL
        MOVE cur TO BI-RESULT
    END-IF
    *> the optional 4th argument receives the number of replacements
    IF BI-ARGC >= 4
        COMPUTE ai = BI-BASE + 3
        IF sk-t(ai) = T-REF
            MOVE sk-h(ai) TO bxn
            MOVE T-INT TO cv-t
            MOVE 0 TO cv-h
            MOVE cnt-all TO cv-i
            MOVE cv TO g-box(bxn)
        END-IF
    END-IF
    GOBACK.

*> each element of the subject array (nested arrays become "Array")
SUBJECT-ARRAY.
    CALL "arr_alloc" USING out-h
    MOVE s-h TO sub-h
    PERFORM VARYING si FROM 0 BY 1 UNTIL si >= a-used(sub-h)
        COMPUTE slot = a-base(sub-h) + si
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kc
            CALL "val_deref" USING e-val(slot) el
            MOVE el TO cur
            CALL "val_str" USING cur cur
            PERFORM REPLACE-ALL
            CALL "arr_set" USING out-h kc cur
        END-IF
    END-PERFORM.

*> cur := cur with every search item replaced, in order
REPLACE-ALL.
    IF f-t = T-ARRAY
        MOVE 0 TO tk
        PERFORM VARYING fi FROM 0 BY 1 UNTIL fi >= a-used(f-h)
            COMPUTE fs = a-base(f-h) + fi
            IF e-kt(fs) NOT = 0
                CALL "val_deref" USING e-val(fs) el
                MOVE el TO sc
                IF sc-t NOT = T-STRING
                    CALL "val_str" USING sc sc
                END-IF
                IF t-t = T-ARRAY
                    PERFORM NEXT-REPL
                ELSE
                    MOVE tstr TO rc
                END-IF
                PERFORM REPL-ONE
            END-IF
        END-PERFORM
    ELSE
        MOVE f TO sc
        IF sc-t NOT = T-STRING
            CALL "val_str" USING sc sc
        END-IF
        IF t-t = T-ARRAY
            MOVE t TO rc
            CALL "val_str" USING rc rc
        ELSE
            MOVE tstr TO rc
        END-IF
        PERFORM REPL-ONE
    END-IF.

*> rc := next live element of the replace array (empty once exhausted)
NEXT-REPL.
    MOVE 0 TO found
    PERFORM UNTIL found = 1 OR tk >= a-used(t-h)
        COMPUTE ts = a-base(t-h) + tk
        ADD 1 TO tk
        IF e-kt(ts) NOT = 0
            MOVE 1 TO found
            CALL "val_deref" USING e-val(ts) rc
            IF rc-t NOT = T-STRING
                CALL "val_str" USING rc rc
            END-IF
        END-IF
    END-PERFORM
    IF found = 0
        MOVE T-STRING TO rc-t
        MOVE 0 TO rc-h
        MOVE 0 TO rc-i
    END-IF.

*> cur := cur with every occurrence of sc replaced by rc
REPL-ONE.
    MOVE cur-i TO l
    MOVE sc-i TO m
    MOVE rc-i TO n
    IF m > 0
        MOVE FUNCTION LOWER-CASE(g-heap(cur-h:l)) TO lowbuf(1:l)
        MOVE FUNCTION LOWER-CASE(g-heap(sc-h:m)) TO lowsc(1:m)
        MOVE 0 TO i p
        PERFORM UNTIL i >= l OR p > 4190000
            IF i + m <= l AND lowbuf(i + 1:m) = lowsc(1:m)
                ADD 1 TO cnt-all
                IF n > 0
                    MOVE g-heap(rc-h:n) TO buf(p + 1:n)
                    ADD n TO p
                END-IF
                ADD m TO i
            ELSE
                ADD 1 TO p
                MOVE g-heap(cur-h + i:1) TO buf(p:1)
                ADD 1 TO i
            END-IF
        END-PERFORM
        CALL "str_make" USING buf p cur
    END-IF.
END PROGRAM bi_str_ireplace.
