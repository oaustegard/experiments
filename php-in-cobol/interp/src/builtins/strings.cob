>>SOURCE FORMAT IS FREE
*> String functions.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strlen.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 l     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    CALL "bi_ret_len" USING BI-CALL l
    GOBACK.
END PROGRAM bi_strlen.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_repeat.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 n     BINARY-DOUBLE SIGNED.
01 i     BINARY-LONG.
01 l     BINARY-LONG.
01 o     BINARY-LONG.
01 total BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_int" USING BI-CALL two-n n
    IF n < 0
        CALL "rt_throw" USING "ValueError\"
            "str_repeat(): Argument #2 ($times) must be greater than or equal to 0\"
        GOBACK
    END-IF
    MOVE s-i TO l
    COMPUTE total = l * n
    IF total > 30000000 OR g-htop + total > 200000000
        CALL "rt_fatal_msg" USING "Allowed memory size of 134217728 bytes exhausted\"
        GOBACK
    END-IF
    MOVE g-htop TO o
    IF l > 0
        PERFORM VARYING i FROM 1 BY 1 UNTIL i > n
            MOVE g-heap(s-h:l) TO g-heap(g-htop:l)
            ADD l TO g-htop
        END-PERFORM
    END-IF
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE total TO R-I
    GOBACK.
END PROGRAM bi_str_repeat.

*> implode(separator, array) or implode(array)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_implode.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sep==.
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 first-f BINARY-LONG.
01 sep-msg PIC X(160).
01 buf   PIC X(4194304).
01 p     BINARY-LONG.
01 l     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    IF BI-ARGC = 1
        CALL "bi_arg" USING BI-CALL one-n a
        MOVE T-STRING TO sep-t
        MOVE 1 TO sep-h
        MOVE 0 TO sep-i
    ELSE
        CALL "bi_arg" USING BI-CALL one-n sep
        IF sep-t = T-ARRAY
            MOVE SPACES TO sep-msg
            STRING BI-NAME DELIMITED BY SPACE
                "(): Argument #1 ($separator) must be of type string, array given\"
                DELIMITED BY SIZE INTO sep-msg
            CALL "rt_throw" USING "TypeError\" sep-msg
            GOBACK
        END-IF
        CALL "bi_str" USING BI-CALL one-n sep
        CALL "bi_arg" USING BI-CALL two-n a
    END-IF
    IF a-t NOT = T-ARRAY
        CALL "rt_throw" USING "TypeError\" "implode(): Argument #2 ($array) must be of type ?array, string given\"
        GOBACK
    END-IF
    MOVE a-h TO h
    MOVE 0 TO p
    MOVE 1 TO first-f
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            IF first-f = 0
                MOVE sep-i TO l
                IF l > 0 AND p + l < 4194000
                    MOVE g-heap(sep-h:l) TO buf(p + 1:l)
                    ADD l TO p
                END-IF
            END-IF
            MOVE 0 TO first-f
            CALL "val_deref" USING e-val(slot) v
            CALL "val_str" USING v v
            MOVE v-i TO l
            IF l > 0 AND p + l < 4194000
                MOVE g-heap(v-h:l) TO buf(p + 1:l)
                ADD l TO p
            END-IF
        END-IF
    END-PERFORM
    CALL "str_make" USING buf p BI-RESULT
    GOBACK.
END PROGRAM bi_implode.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_join.
DATA DIVISION.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    CALL "bi_implode" USING BI-CALL
    GOBACK.
END PROGRAM bi_join.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_explode.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==sep==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==piece==.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 h     BINARY-LONG.
01 i     BINARY-LONG.
01 st    BINARY-LONG.
01 sl    BINARY-LONG.
01 l     BINARY-LONG.
01 n     BINARY-LONG.
01 lim   BINARY-DOUBLE SIGNED.
01 ap    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n sep
    CALL "bi_str" USING BI-CALL two-n s
    MOVE 9223372036854775807 TO lim
    IF BI-ARGC = 3 CALL "bi_int" USING BI-CALL three-n lim END-IF
    IF sep-i = 0
        CALL "rt_throw" USING "ValueError\" "explode(): Argument #1 ($separator) must not be empty\"
        GOBACK
    END-IF
    IF lim = 0 MOVE 1 TO lim END-IF
    CALL "arr_alloc" USING h
    MOVE sep-i TO sl
    MOVE s-i TO l
    MOVE 0 TO st n
    MOVE 0 TO i
    PERFORM UNTIL i > l - sl OR (lim > 0 AND n >= lim - 1)
        IF g-heap(s-h + i:sl) = g-heap(sep-h:sl)
            PERFORM ADD-PIECE
            ADD sl TO i
            MOVE i TO st
        ELSE
            ADD 1 TO i
        END-IF
    END-PERFORM
    MOVE l TO i
    PERFORM ADD-PIECE
    IF lim < 0
        PERFORM UNTIL lim = 0 OR a-n(h) = 0
            SUBTRACT 1 FROM a-used(h)
            SUBTRACT 1 FROM a-n(h)
            ADD 1 TO lim
        END-PERFORM
        MOVE a-used(h) TO a-next(h)
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE h TO R-H
    GOBACK.

ADD-PIECE.
    MOVE T-STRING TO piece-t
    COMPUTE piece-h = s-h + st
    COMPUTE piece-i = i - st
    CALL "arr_append" USING h piece ap
    ADD 1 TO n.
END PROGRAM bi_explode.

*> shared by strtoupper / strtolower / ucfirst / lcfirst: case_map BI-CALL mode
IDENTIFICATION DIVISION.
PROGRAM-ID. case_map.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
01 l     BINARY-LONG.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 o     BINARY-LONG.
01 b     PIC X.
01 bn    REDEFINES b BINARY-CHAR UNSIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-mode BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-mode.
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE s-i TO l
    MOVE g-htop TO o
    IF l > 0
        MOVE g-heap(s-h:l) TO g-heap(o:l)
        ADD l TO g-htop
    END-IF
    MOVE l TO n
    IF p-mode > 2 AND n > 1 MOVE 1 TO n END-IF
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= n
        MOVE g-heap(o + i:1) TO b
        IF p-mode = 1 OR p-mode = 3
            IF bn >= 97 AND bn <= 122 SUBTRACT 32 FROM bn END-IF
        ELSE
            IF bn >= 65 AND bn <= 90 ADD 32 TO bn END-IF
        END-IF
        MOVE b TO g-heap(o + i:1)
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    MOVE l TO R-I
    GOBACK.
END PROGRAM case_map.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strtoupper.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "case_map" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_strtoupper.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strtolower.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 2.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "case_map" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_strtolower.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ucfirst.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 3.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "case_map" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_ucfirst.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_substr.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 ok    BINARY-LONG.
01 st    BINARY-DOUBLE SIGNED.
01 n     BINARY-DOUBLE SIGNED.
01 l     BINARY-DOUBLE SIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_int" USING BI-CALL two-n st
    MOVE s-i TO l
    IF st < 0
        ADD l TO st
        IF st < 0 MOVE 0 TO st END-IF
    END-IF
    IF st > l MOVE l TO st END-IF
    COMPUTE n = l - st
    CALL "bi_arg" USING BI-CALL three-n v
    IF v-t NOT = T-NULL
        CALL "bi_int" USING BI-CALL three-n l
        IF l < 0
            ADD l TO n
        ELSE
            IF l < n MOVE l TO n END-IF
        END-IF
    END-IF
    IF n < 0 MOVE 0 TO n END-IF
    MOVE T-STRING TO R-T
    COMPUTE R-H = s-h + st
    MOVE n TO R-I
    GOBACK.
END PROGRAM bi_substr.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_strpos.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nd==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n BINARY-LONG VALUE 0.
01 ok    BINARY-LONG.
01 st    BINARY-DOUBLE SIGNED.
01 i     BINARY-LONG.
01 l     BINARY-LONG.
01 m     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_str" USING BI-CALL two-n nd
    MOVE 0 TO st
    IF BI-ARGC = 3 CALL "bi_int" USING BI-CALL three-n st END-IF
    MOVE s-i TO l
    MOVE nd-i TO m
    IF st < 0 ADD l TO st END-IF
    IF st < 0 OR st > l
        CALL "rt_throw" USING "ValueError\"
            "strpos(): Argument #3 ($offset) must be contained in argument #1 ($haystack)\"
        GOBACK
    END-IF
    MOVE st TO i
    PERFORM UNTIL i + m > l
        IF m = 0
            CALL "bi_ret_len" USING BI-CALL i
            GOBACK
        END-IF
        IF g-heap(s-h + i:m) = g-heap(nd-h:m)
            CALL "bi_ret_len" USING BI-CALL i
            GOBACK
        END-IF
        ADD 1 TO i
    END-PERFORM
    CALL "bi_ret_bool" USING BI-CALL zero-n
    GOBACK.
END PROGRAM bi_strpos.

*> str_replace(search, replace, subject): search, replace and subject may be arrays
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_replace.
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
01 cnt-all BINARY-LONG.
01 bxn   BINARY-LONG.
01 ai    BINARY-LONG.
01 buf   PIC X(4194304).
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
        MOVE 0 TO i p
        PERFORM UNTIL i >= l OR p > 4190000
            IF i + m <= l AND g-heap(cur-h + i:m) = g-heap(sc-h:m)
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
END PROGRAM bi_str_replace.

*> trim_map BI-CALL mode: 1 left, 2 right, 3 both (default characters)
IDENTIFICATION DIVISION.
PROGRAM-ID. trim_map.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cl==.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 st    BINARY-LONG.
01 en    BINARY-LONG.
01 i     BINARY-LONG.
01 n     BINARY-LONG.
01 hit   BINARY-LONG.
01 chars PIC X(256).
01 b     PIC X.
01 flags PIC X(256).
01 j     BINARY-LONG.
01 c     BINARY-LONG.
01 lo    BINARY-LONG.
01 hi    BINARY-LONG.
01 fname PIC X(8).
01 wmsg  PIC X(256).
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-mode BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-mode.
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    MOVE x"20090A0D000B" TO chars
    MOVE 6 TO n
    IF BI-ARGC = 2
        CALL "bi_str" USING BI-CALL two-n cl
        MOVE cl-i TO n
        IF n > 256 MOVE 256 TO n END-IF
        IF n > 0 MOVE g-heap(cl-h:n) TO chars(1:n) END-IF
    END-IF
    PERFORM BUILD-FLAGS
    MOVE 0 TO st
    MOVE s-i TO en
    IF p-mode = 1 OR p-mode = 3
        PERFORM UNTIL st >= en
            MOVE g-heap(s-h + st:1) TO b
            PERFORM IN-SET
            IF hit = 0 EXIT PERFORM END-IF
            ADD 1 TO st
        END-PERFORM
    END-IF
    IF p-mode >= 2
        PERFORM UNTIL en <= st
            MOVE g-heap(s-h + en - 1:1) TO b
            PERFORM IN-SET
            IF hit = 0 EXIT PERFORM END-IF
            SUBTRACT 1 FROM en
        END-PERFORM
    END-IF
    MOVE T-STRING TO R-T
    COMPUTE R-H = s-h + st
    COMPUTE R-I = en - st
    GOBACK.

*> flags(k:1) = "1" when byte k-1 is in the list; "a..z" is a range.
*> A bad ".." (no left or right character, or not incrementing) warns and is skipped, as in PHP.
BUILD-FLAGS.
    MOVE ALL "0" TO flags
    IF p-mode = 1
        MOVE "ltrim" TO fname
    ELSE
        IF p-mode = 2 MOVE "rtrim" TO fname ELSE MOVE "trim" TO fname END-IF
    END-IF
    MOVE 1 TO j
    PERFORM UNTIL j > n
        IF j + 3 <= n AND chars(j + 1:2) = ".."
            AND FUNCTION ORD(chars(j + 3:1)) >= FUNCTION ORD(chars(j:1))
            COMPUTE lo = FUNCTION ORD(chars(j:1))
            COMPUTE hi = FUNCTION ORD(chars(j + 3:1))
            PERFORM VARYING c FROM lo BY 1 UNTIL c > hi
                MOVE "1" TO flags(c:1)
            END-PERFORM
            ADD 4 TO j
        ELSE
            IF j + 1 <= n AND chars(j:2) = ".."
                PERFORM RANGE-ERROR
                ADD 1 TO j
            ELSE
                COMPUTE c = FUNCTION ORD(chars(j:1))
                MOVE "1" TO flags(c:1)
                ADD 1 TO j
            END-IF
        END-IF
    END-PERFORM.

RANGE-ERROR.
    MOVE SPACES TO wmsg
    EVALUATE TRUE
        WHEN j = 1
            STRING fname DELIMITED BY SPACE
                "(): Invalid '..'-range, no character to the left of '..'\"
                DELIMITED BY SIZE INTO wmsg
        WHEN j + 1 >= n
            STRING fname DELIMITED BY SPACE
                "(): Invalid '..'-range, no character to the right of '..'\"
                DELIMITED BY SIZE INTO wmsg
        WHEN FUNCTION ORD(chars(j - 1:1)) > FUNCTION ORD(chars(j + 2:1))
            STRING fname DELIMITED BY SPACE
                "(): Invalid '..'-range, '..'-range needs to be incrementing\"
                DELIMITED BY SIZE INTO wmsg
        WHEN OTHER
            STRING fname DELIMITED BY SPACE
                "(): Invalid '..'-range\"
                DELIMITED BY SIZE INTO wmsg
    END-EVALUATE
    CALL "rt_warn" USING wmsg.

IN-SET.
    COMPUTE c = FUNCTION ORD(b)
    IF flags(c:1) = "1" MOVE 1 TO hit ELSE MOVE 0 TO hit END-IF.
END PROGRAM trim_map.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_trim.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 3.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "trim_map" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_trim.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_ltrim.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "trim_map" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_ltrim.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_rtrim.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 mode-n BINARY-LONG VALUE 2.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "trim_map" USING BI-CALL mode-n
    GOBACK.
END PROGRAM bi_rtrim.
