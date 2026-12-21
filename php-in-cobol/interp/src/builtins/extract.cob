>>SOURCE FORMAT IS FREE
*> extract(array, flags = EXTR_OVERWRITE, prefix = ""): defines variables of
*> the calling scope from the keys of an array. Modes 0 (overwrite), 1 (skip
*> existing), 2 (prefix if exists), 3 (prefix all), 4 (prefix invalid),
*> 5 (prefix if exists, only), 6 (if exists); EXTR_REFS (256) binds the
*> variables by reference. Returns the number of variables defined.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_extract.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==ev==.
COPY "cell.cpy" REPLACING ==:X:== BY ==kv==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==tg==.
COPY "cell.cpy" REPLACING ==:X:== BY ==pfx==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok      BINARY-LONG.
01 h       BINARY-LONG.
01 flags   BINARY-DOUBLE SIGNED.
01 xmode    BINARY-DOUBLE SIGNED.
01 refmode  BINARY-LONG VALUE 0.
01 count-v BINARY-LONG.
01 i       BINARY-LONG.
01 slot    BINARY-LONG.
01 st      BINARY-LONG.
01 fx      BINARY-LONG.
01 f       BINARY-LONG.
01 v       BINARY-LONG.
01 ix      BINARY-LONG.
01 k       BINARY-LONG.
01 l       BINARY-LONG.
01 b       BINARY-LONG.
01 o       BINARY-LONG.
01 found   BINARY-LONG.
01 ex      BINARY-LONG.
01 isname  BINARY-LONG.
01 kvalid  BINARY-LONG.
01 pick    BINARY-LONG.
01 pl      BINARY-LONG.
01 dslot   BINARY-LONG.
01 ed      PIC -(20)9.
01 dg      PIC X(21).
01 dl      BINARY-LONG.
01 cc      PIC X.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL one-n h ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO flags
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n flags
    END-IF
    COMPUTE xmode = FUNCTION MOD(flags, 256)
    MOVE 0 TO refmode
    IF FUNCTION MOD(flags, 512) >= 256
        MOVE 1 TO refmode
    END-IF
    IF flags < 0 OR flags > 511 OR xmode > 6
        CALL "rt_throw" USING "ValueError\"
            "extract(): Argument #2 ($flags) must be a valid extract type\"
        GOBACK
    END-IF
    MOVE 0 TO pl
    IF xmode >= 2 AND xmode <= 5
        IF BI-ARGC < 3
            CALL "rt_throw" USING "ValueError\"
                "extract(): Argument #3 ($prefix) is required when using this extract type\"
            GOBACK
        END-IF
        CALL "bi_str" USING BI-CALL three-n pfx
        MOVE pfx-i TO pl
        IF pl > 0
            MOVE pfx TO tg
            PERFORM CHECK-NAME
            IF isname = 0
                CALL "rt_throw" USING "ValueError\"
                    "extract(): Argument #3 ($prefix) must be a valid identifier\"
                GOBACK
            END-IF
        END-IF
    END-IF
    MOVE 0 TO count-v
    MOVE g-fp TO f
    MOVE fr-func(f) TO fx
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            CALL "arr_key" USING slot kv
            PERFORM PICK-NAME
            IF pick = 1
                PERFORM DEFINE-VAR
            END-IF
        END-IF
    END-PERFORM
    MOVE count-v TO b
    CALL "bi_ret_int" USING BI-CALL count-v
    GOBACK.

*> tg = target variable name for key kv; pick = 1 when it is to be defined
PICK-NAME.
    MOVE 0 TO pick
    MOVE kv TO tg
    PERFORM CHECK-NAME
    MOVE isname TO kvalid
    EVALUATE xmode
        WHEN 0
        WHEN 1
            IF kvalid = 1
                MOVE 1 TO pick
            END-IF
        WHEN 6
            IF kvalid = 1
                PERFORM FIND-VAR
                IF ex = 1
                    MOVE 1 TO pick
                END-IF
            END-IF
        WHEN 2
            IF kvalid = 1
                PERFORM FIND-VAR
                IF ex = 1
                    PERFORM MAKE-PREFIXED
                END-IF
                MOVE 1 TO pick
            END-IF
        WHEN 3
            *> an empty string key has no name to prefix: skipped
            IF kv-t = T-INT OR kv-i > 0
                PERFORM MAKE-PREFIXED
                MOVE 1 TO pick
            END-IF
        WHEN 4
            IF kvalid = 0
                PERFORM MAKE-PREFIXED
            END-IF
            MOVE 1 TO pick
        WHEN 5
            IF kvalid = 1
                PERFORM FIND-VAR
                IF ex = 1
                    PERFORM MAKE-PREFIXED
                    MOVE 1 TO pick
                END-IF
            END-IF
    END-EVALUATE
    IF pick = 1
        PERFORM CHECK-NAME
        MOVE isname TO pick
    END-IF.

*> isname = 1 when tg is a string that is a plain identifier
CHECK-NAME.
    MOVE 0 TO isname
    IF tg-t NOT = T-STRING OR tg-i < 1
        EXIT PARAGRAPH
    END-IF
    MOVE 1 TO isname
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > tg-i
        MOVE g-heap(tg-h + k - 1:1) TO cc
        IF NOT ((cc >= "a" AND cc <= "z") OR (cc >= "A" AND cc <= "Z")
            OR cc = "_" OR cc >= X"80"
            OR (k > 1 AND cc >= "0" AND cc <= "9"))
            MOVE 0 TO isname
            EXIT PARAGRAPH
        END-IF
    END-PERFORM.

*> tg = prefix + "_" + key of kv (the key as text when it is an int)
MAKE-PREFIXED.
    MOVE g-htop TO o
    PERFORM VARYING k FROM 1 BY 1 UNTIL k > pl
        MOVE g-heap(pfx-h + k - 1:1) TO g-heap(g-htop:1)
        ADD 1 TO g-htop
    END-PERFORM
    MOVE "_" TO g-heap(g-htop:1)
    ADD 1 TO g-htop
    IF kv-t = T-INT
        MOVE kv-i TO ed
        MOVE FUNCTION TRIM(ed) TO dg
        COMPUTE dl = FUNCTION LENGTH(FUNCTION TRIM(ed))
        PERFORM VARYING k FROM 1 BY 1 UNTIL k > dl
            MOVE dg(k:1) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-PERFORM
    ELSE
        PERFORM VARYING k FROM 1 BY 1 UNTIL k > kv-i
            MOVE g-heap(kv-h + k - 1:1) TO g-heap(g-htop:1)
            ADD 1 TO g-htop
        END-PERFORM
    END-IF
    COMPUTE tg-i = g-htop - o
    MOVE o TO tg-h
    MOVE T-STRING TO tg-t.

*> looks up the variable named tg in the calling frame: found = 1 when it is
*> a local (ix = its stack slot); ex = 1 when it currently holds a value
FIND-VAR.
    MOVE 0 TO ex found ix
    MOVE tg-i TO l
    PERFORM VARYING v FROM 1 BY 1 UNTIL v > fn-nlocals(fx)
        COMPUTE k = fn-vars(fx) + v - 1
        IF vn-len(k) = l AND g-heap(vn-off(k):l) = g-heap(tg-h:l)
            COMPUTE ix = fr-base(f) + v - 1
            MOVE 1 TO found
            EXIT PERFORM
        END-IF
    END-PERFORM
    IF found = 1
        IF sk-t(ix) NOT = T-UNDEF
            MOVE 1 TO ex
        END-IF
    ELSE
        IF fr-dyn(f) NOT = 0
            CALL "arr_norm_key" USING tg nm st
            CALL "arr_find" USING fr-dyn(f) nm dslot
            IF dslot NOT = 0
                MOVE 1 TO ex
            END-IF
        END-IF
    END-IF.

*> store e-val(slot) under the name in tg: a local of the calling frame if
*> one has that name, else the frame's dynamic variable table
DEFINE-VAR.
    PERFORM FIND-VAR
    IF xmode = 1 AND ex = 1
        EXIT PARAGRAPH
    END-IF
    IF found = 0
        IF fr-dyn(f) = 0
            CALL "arr_alloc" USING fr-dyn(f)
        END-IF
        CALL "arr_norm_key" USING tg nm st
    END-IF
    IF refmode = 1
        *> EXTR_REFS: the element becomes a reference and the variable is bound to it
        CALL "vm_box" USING e-val(slot)
        MOVE e-val(slot) TO ev
        IF found = 1
            MOVE ev TO g-stk(ix)
        ELSE
            CALL "arr_set" USING fr-dyn(f) nm ev
        END-IF
        ADD 1 TO count-v
        EXIT PARAGRAPH
    END-IF
    CALL "val_deref" USING e-val(slot) ev
    CALL "arr_share" USING ev
    IF found = 1
        IF sk-t(ix) = T-REF
            MOVE sk-h(ix) TO b
            MOVE ev TO g-box(b)
        ELSE
            MOVE ev TO g-stk(ix)
        END-IF
    ELSE
        CALL "arr_set" USING fr-dyn(f) nm ev
    END-IF
    ADD 1 TO count-v.
END PROGRAM bi_extract.
