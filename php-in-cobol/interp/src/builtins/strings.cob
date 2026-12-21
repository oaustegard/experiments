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

*> str_replace(search, replace, subject) for string search and replace
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_str_replace.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==f==.
COPY "cell.cpy" REPLACING ==:X:== BY ==t==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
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
    CALL "bi_arg" USING BI-CALL one-n f
    CALL "bi_arg" USING BI-CALL three-n s
    IF f-t = T-ARRAY OR s-t = T-ARRAY
        DISPLAY "UNSUPPORTED: str_replace with arrays" UPON SYSERR
        CALL "rt_fatal_msg" USING "str_replace with arrays is not implemented\"
        GOBACK
    END-IF
    CALL "bi_str" USING BI-CALL one-n f
    CALL "bi_str" USING BI-CALL two-n t
    CALL "bi_str" USING BI-CALL three-n s
    MOVE s-i TO l
    MOVE f-i TO m
    MOVE t-i TO n
    IF m = 0
        MOVE s TO BI-RESULT
        GOBACK
    END-IF
    MOVE 0 TO i p
    PERFORM UNTIL i >= l OR p > 4190000
        IF i + m <= l AND g-heap(s-h + i:m) = g-heap(f-h:m)
            IF n > 0
                MOVE g-heap(t-h:n) TO buf(p + 1:n)
                ADD n TO p
            END-IF
            ADD m TO i
        ELSE
            ADD 1 TO p
            MOVE g-heap(s-h + i:1) TO buf(p:1)
            ADD 1 TO i
        END-IF
    END-PERFORM
    CALL "str_make" USING buf p BI-RESULT
    GOBACK.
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

IN-SET.
    MOVE 0 TO hit
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > n
        IF chars(i:1) = b
            MOVE 1 TO hit
            EXIT PERFORM
        END-IF
    END-PERFORM.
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
