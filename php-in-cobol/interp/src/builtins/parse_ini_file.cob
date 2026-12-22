>>SOURCE FORMAT IS FREE
*> parse_ini_file(filename [, process_sections [, scanner_mode]]): the file is
*> read whole into the string heap and ini_parse turns it into an array. Every
*> value is a string. Scanner mode INI_SCANNER_NORMAL (0): true/on/yes give "1",
*> false/off/no/none/null give "", a bare identifier that names a built-in
*> constant gives its value. INI_SCANNER_RAW (1): values are kept as written
*> (quotes removed). INI_SCANNER_TYPED (2): bare true/on/yes, false/off/no/none
*> and null give bool and NULL, a numeric value gives int or float, a quoted
*> value stays a string. Unsupported: key[sub], a quoted value
*> with a backslash, ${} and the expression characters, and any syntax error
*> (PHP's parse warnings are not produced). A missing file gives false.
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_parse_ini_file.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==fnm==.
COPY "cell.cpy" REPLACING ==:X:== BY ==flg==.
01 one-n     BINARY-LONG VALUE 1.
01 two-n     BINARY-LONG VALUE 2.
01 three-n   BINARY-LONG VALUE 3.
01 ok        BINARY-LONG.
01 wmsg      PIC X(1200).
01 proc-f    BINARY-LONG.
01 mode-w    BINARY-DOUBLE SIGNED.
01 mode-v    BINARY-LONG.
01 hoff      BINARY-LONG.
01 hlen      BINARY-LONG.
01 top-h        BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n fnm
    MOVE 0 TO proc-f
    IF BI-ARGC >= 2
        CALL "bi_arg" USING BI-CALL two-n flg
        CALL "val_bool" USING flg proc-f
    END-IF
    MOVE 0 TO mode-w
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n mode-w
    END-IF
    IF mode-w < 0 OR mode-w > 2
        CALL "unsupported" USING "parse_ini_file with an unknown scanner mode\"
        GOBACK
    END-IF
    MOVE mode-w TO mode-v
    MOVE T-FALSE TO R-T
    MOVE 0 TO R-H R-I
    IF fnm-i < 1 OR fnm-i > 1024
        GOBACK
    END-IF
    CALL "file_slurp" USING fnm hoff hlen ok
    IF ok = 0
        MOVE SPACES TO wmsg
        STRING "parse_ini_file(" g-heap(fnm-h:fnm-i)
               "): Failed to open stream: No such file or directory\"
            DELIMITED BY SIZE INTO wmsg
        CALL "rt_warn" USING wmsg
        GOBACK
    END-IF
    CALL "ini_parse" USING hoff hlen proc-f mode-v top-h
    IF top-h < 0
        GOBACK
    END-IF
    MOVE T-ARRAY TO R-T
    MOVE top-h TO R-H
    MOVE 0 TO R-I
    GOBACK.
END PROGRAM bi_parse_ini_file.

*> ini_parse hoff len proc mode result: parses the ini text at heap offset hoff
*> (len bytes) into a new array in result. proc 1 nests the sections; mode 0 is
*> INI_SCANNER_NORMAL, 1 INI_SCANNER_RAW.
IDENTIFICATION DIVISION.
PROGRAM-ID. ini_parse.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==kc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==nk==.
COPY "cell.cpy" REPLACING ==:X:== BY ==vc==.
COPY "cell.cpy" REPLACING ==:X:== BY ==ac==.
COPY "cell.cpy" REPLACING ==:X:== BY ==cv==.
01 one-l     BINARY-LONG VALUE 1.
01 lit-one   PIC X VALUE "1".
01 w-p       BINARY-LONG.
01 w-end     BINARY-LONG.
01 w-cc      PIC X.
01 w-ks      BINARY-LONG.
01 w-kl      BINARY-LONG.
01 w-eq      BINARY-LONG.
01 w-vs      BINARY-LONG.
01 w-vl      BINARY-LONG.
01 w-top-h      BINARY-LONG.
01 w-cur     BINARY-LONG.
01 w-sub     BINARY-LONG.
01 w-slot    BINARY-LONG.
01 w-st      BINARY-LONG.
01 w-app     BINARY-LONG.
01 w-app-ok BINARY-LONG.
01 w-i       BINARY-LONG.
01 w-idf     BINARY-LONG.
01 w-lowc    BINARY-LONG.
01 w-found   BINARY-LONG.
01 w-up      PIC X(64).
01 w-word    PIC X(64).
01 w-line    BINARY-LONG.
01 w-ln-ed   PIC Z(9)9.
01 w-msg     PIC X(4096).
LINKAGE SECTION.
01 l-hoff BINARY-LONG.
01 l-hlen BINARY-LONG.
01 l-proc BINARY-LONG.
01 l-mode BINARY-LONG.
01 l-res  BINARY-LONG.
PROCEDURE DIVISION USING l-hoff l-hlen l-proc l-mode l-res.
    MOVE 0 TO w-top-h
    CALL "arr_alloc" USING w-top-h
    MOVE w-top-h TO w-cur
    MOVE l-hoff TO w-p
    COMPUTE w-end = l-hoff + l-hlen - 1
    PERFORM UNTIL w-p > w-end
        PERFORM SKIP-BLANK
        IF w-p > w-end
            EXIT PERFORM
        END-IF
        MOVE g-heap(w-p:1) TO w-cc
        EVALUATE TRUE
            WHEN w-cc = ";"
                PERFORM SKIP-LINE
            WHEN w-cc = "["
                PERFORM SECTION-LINE
            WHEN OTHER
                PERFORM ENTRY-LINE
        END-EVALUATE
    END-PERFORM
    MOVE w-top-h TO l-res
    GOBACK.

*> the line (1-based) of the text at w-p, into w-ln-ed
ERR-LINE.
    MOVE 1 TO w-line
    PERFORM VARYING w-i FROM l-hoff BY 1 UNTIL w-i >= w-p
        IF g-heap(w-i:1) = x"0A"
            ADD 1 TO w-line
        END-IF
    END-PERFORM
    MOVE w-line TO w-ln-ed.

*> a syntax error: PHP's warning, then the parse gives false (l-res -1)
SYNTAX-EOF-QUOTE.
    PERFORM ERR-LINE
    MOVE SPACES TO w-msg
    STRING "syntax error, unexpected end of file, expecting TC_DOLLAR_CURLY or TC_QUOTED_STRING or '"
           x"22" "' in Unknown on line " FUNCTION TRIM(w-ln-ed) x"0A" x"5C"
           DELIMITED BY SIZE INTO w-msg
    CALL "rt_warn" USING w-msg
    MOVE -1 TO l-res
    GOBACK.

SYNTAX-EQUALS.
    PERFORM ERR-LINE
    MOVE SPACES TO w-msg
    STRING "syntax error, unexpected '=' in Unknown on line " FUNCTION TRIM(w-ln-ed) x"0A" x"5C"
           DELIMITED BY SIZE INTO w-msg
    CALL "rt_warn" USING w-msg
    MOVE -1 TO l-res
    GOBACK.

*> blanks and line ends before a line
SKIP-BLANK.
    PERFORM UNTIL w-p > w-end
        MOVE g-heap(w-p:1) TO w-cc
        IF w-cc = " " OR w-cc = x"09" OR w-cc = x"0D" OR w-cc = x"0A"
            ADD 1 TO w-p
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM.

*> spaces and tabs only (the rest of the line stays)
SKIP-SPACES.
    PERFORM UNTIL w-p > w-end
        MOVE g-heap(w-p:1) TO w-cc
        IF w-cc = " " OR w-cc = x"09"
            ADD 1 TO w-p
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM.

*> past the next line end
SKIP-LINE.
    PERFORM UNTIL w-p > w-end
        MOVE g-heap(w-p:1) TO w-cc
        ADD 1 TO w-p
        IF w-cc = x"0A"
            EXIT PERFORM
        END-IF
    END-PERFORM.

*> after a value or a section: blanks, then a comment or the line end
CHECK-TAIL.
    PERFORM SKIP-SPACES
    IF w-p <= w-end
        MOVE g-heap(w-p:1) TO w-cc
        IF w-cc NOT = ";" AND w-cc NOT = x"0A" AND w-cc NOT = x"0D"
            CALL "unsupported" USING "text after an ini value\"
            GOBACK
        END-IF
    END-IF.

*> trims blanks from the key at w-ks (length w-kl)
TRIM-KEY.
    PERFORM UNTIL w-kl = 0
        MOVE g-heap(w-ks:1) TO w-cc
        IF w-cc = " " OR w-cc = x"09"
            ADD 1 TO w-ks
            SUBTRACT 1 FROM w-kl
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    PERFORM UNTIL w-kl = 0
        MOVE g-heap(w-ks + w-kl - 1:1) TO w-cc
        IF w-cc = " " OR w-cc = x"09"
            SUBTRACT 1 FROM w-kl
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM.

*> [name] on a line of its own
SECTION-LINE.
    ADD 1 TO w-p
    MOVE w-p TO w-ks
    PERFORM UNTIL w-p > w-end
        MOVE g-heap(w-p:1) TO w-cc
        IF w-cc = "]" OR w-cc = x"0A"
            EXIT PERFORM
        END-IF
        ADD 1 TO w-p
    END-PERFORM
    IF w-p > w-end OR w-cc NOT = "]"
        CALL "unsupported" USING "an ini section without its closing bracket\"
        GOBACK
    END-IF
    COMPUTE w-kl = w-p - w-ks
    PERFORM TRIM-KEY
    IF w-kl = 0
        CALL "unsupported" USING "an empty ini section name\"
        GOBACK
    END-IF
    ADD 1 TO w-p
    PERFORM CHECK-TAIL
    PERFORM SKIP-LINE
    IF l-proc = 1
        MOVE T-STRING TO kc-t
        MOVE w-ks TO kc-h
        MOVE w-kl TO kc-i
        CALL "arr_norm_key" USING kc nk w-st
        CALL "arr_find" USING w-top-h nk w-slot
        IF w-slot = 0
            CALL "arr_alloc" USING w-sub
            MOVE T-ARRAY TO vc-t
            MOVE w-sub TO vc-h
            MOVE 0 TO vc-i
            CALL "arr_set" USING w-top-h nk vc
            MOVE w-sub TO w-cur
        ELSE
            IF e-t(w-slot) NOT = T-ARRAY
                CALL "unsupported" USING "an ini section with the name of a value\"
                GOBACK
            END-IF
            MOVE e-h(w-slot) TO w-cur
        END-IF
    END-IF.

*> key = value, key[] = value, on a line of its own
ENTRY-LINE.
    MOVE w-p TO w-ks
    PERFORM UNTIL w-p > w-end
        MOVE g-heap(w-p:1) TO w-cc
        IF w-cc = "=" OR w-cc = x"0A" OR w-cc = x"0D"
            EXIT PERFORM
        END-IF
        ADD 1 TO w-p
    END-PERFORM
    IF w-p > w-end OR w-cc NOT = "="
        CALL "unsupported" USING "an ini line without an equals sign\"
        GOBACK
    END-IF
    MOVE w-p TO w-eq
    COMPUTE w-kl = w-eq - w-ks
    PERFORM TRIM-KEY
    MOVE 0 TO w-app
    IF w-kl >= 2
        IF g-heap(w-ks + w-kl - 1:1) = "]" AND g-heap(w-ks + w-kl - 2:1) = "["
            MOVE 1 TO w-app
            SUBTRACT 2 FROM w-kl
            PERFORM TRIM-KEY
        END-IF
    END-IF
    MOVE 0 TO w-i
    PERFORM VARYING w-i FROM 0 BY 1 UNTIL w-i >= w-kl
        MOVE g-heap(w-ks + w-i:1) TO w-cc
        IF w-cc = "[" OR w-cc = "]"
            CALL "unsupported" USING "an ini key with brackets (key[sub])\"
            GOBACK
        END-IF
    END-PERFORM
    IF w-kl = 0
        CALL "unsupported" USING "an empty ini key\"
        GOBACK
    END-IF
    MOVE T-STRING TO kc-t
    MOVE w-ks TO kc-h
    MOVE w-kl TO kc-i
    CALL "arr_norm_key" USING kc nk w-st
    ADD 1 TO w-p
    PERFORM SKIP-SPACES
    PERFORM VALUE-PART
    IF w-app = 1
        PERFORM APPEND-VALUE
    ELSE
        PERFORM STORE-VALUE
    END-IF
    PERFORM SKIP-LINE.

*> the value at w-p: sets vc
VALUE-PART.
    MOVE T-STRING TO vc-t
    MOVE g-htop TO vc-h
    MOVE 0 TO vc-i
    IF w-p > w-end
        EXIT PARAGRAPH
    END-IF
    MOVE g-heap(w-p:1) TO w-cc
    EVALUATE TRUE
        WHEN w-cc = x"0A" OR w-cc = x"0D" OR w-cc = ";"
            CONTINUE
        WHEN w-cc = '"'
            PERFORM QUOTED-VALUE
        WHEN w-cc = "'"
            CALL "unsupported" USING "a single-quoted ini value\"
            GOBACK
        WHEN OTHER
            PERFORM BARE-VALUE
    END-EVALUATE.

*> "text": the text as written (a backslash or, in normal mode, ${ is unsupported)
QUOTED-VALUE.
    ADD 1 TO w-p
    MOVE w-p TO w-vs
    PERFORM UNTIL w-p > w-end
        MOVE g-heap(w-p:1) TO w-cc
        IF w-cc = '"'
            EXIT PERFORM
        END-IF
        IF w-cc = x"5C"
            CALL "unsupported" USING "a backslash in a quoted ini value\"
            GOBACK
        END-IF
        ADD 1 TO w-p
    END-PERFORM
    IF w-p > w-end
        PERFORM SYNTAX-EOF-QUOTE
    END-IF
    COMPUTE w-vl = w-p - w-vs
    ADD 1 TO w-p
    PERFORM CHECK-TAIL
    IF l-mode NOT = 1
        PERFORM VARYING w-i FROM 0 BY 1 UNTIL w-i >= w-vl
            IF g-heap(w-vs + w-i:1) = "$"
                CALL "unsupported" USING "a variable in an ini value (${})\"
                GOBACK
            END-IF
        END-PERFORM
    END-IF
    PERFORM SET-TEXT.

*> a bare value: up to ';' or the line end, trailing blanks dropped
BARE-VALUE.
    MOVE w-p TO w-vs
    PERFORM UNTIL w-p > w-end
        MOVE g-heap(w-p:1) TO w-cc
        IF w-cc = ";" OR w-cc = x"0A" OR w-cc = x"0D"
            EXIT PERFORM
        END-IF
        IF w-cc = "="
            PERFORM SYNTAX-EQUALS
        END-IF
        IF w-cc = '"' OR w-cc = x"5C" OR w-cc = "'"
            CALL "unsupported" USING "a quote or backslash in an ini value\"
            GOBACK
        END-IF
        IF l-mode NOT = 1
            IF w-cc = "$" OR w-cc = "{" OR w-cc = "}" OR w-cc = "&"
               OR w-cc = "|" OR w-cc = "~" OR w-cc = "!"
               OR w-cc = "(" OR w-cc = ")"
                CALL "unsupported" USING "an expression or variable in an ini value\"
                GOBACK
            END-IF
        END-IF
        ADD 1 TO w-p
    END-PERFORM
    COMPUTE w-vl = w-p - w-vs
    PERFORM UNTIL w-vl = 0
        MOVE g-heap(w-vs + w-vl - 1:1) TO w-cc
        IF w-cc = " " OR w-cc = x"09"
            SUBTRACT 1 FROM w-vl
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    EVALUATE l-mode
        WHEN 0 PERFORM NORMAL-WORD
        WHEN 2 PERFORM TYPED-WORD
        WHEN OTHER PERFORM SET-TEXT
    END-EVALUATE.

*> typed mode: a number gives int or float, true/on/yes, false/off/no/none and
*> null give bool and NULL, a constant name its value, anything else the text
TYPED-WORD.
    PERFORM SET-TEXT
    IF w-vl > 0
        CALL "val_numstr" USING vc cv w-found
        IF w-found = 0
            MOVE cv TO vc
            EXIT PARAGRAPH
        END-IF
    END-IF
    IF w-vl = 0 OR w-vl > 64
        EXIT PARAGRAPH
    END-IF
    MOVE SPACES TO w-up
    MOVE FUNCTION UPPER-CASE(g-heap(w-vs:w-vl)) TO w-up(1:w-vl)
    EVALUATE TRUE
        WHEN w-up(1:w-vl) = "TRUE" OR w-up(1:w-vl) = "ON" OR w-up(1:w-vl) = "YES"
            MOVE T-TRUE TO vc-t
            MOVE 0 TO vc-h vc-i
        WHEN w-up(1:w-vl) = "FALSE" OR w-up(1:w-vl) = "OFF" OR w-up(1:w-vl) = "NO"
             OR w-up(1:w-vl) = "NONE"
            MOVE T-FALSE TO vc-t
            MOVE 0 TO vc-h vc-i
        WHEN w-up(1:w-vl) = "NULL"
            MOVE T-NULL TO vc-t
            MOVE 0 TO vc-h vc-i
        WHEN OTHER
            PERFORM CONSTANT-WORD
    END-EVALUATE.

*> normal mode: a boolean or null word, or a built-in constant name
NORMAL-WORD.
    IF w-vl = 0
        PERFORM SET-TEXT
        EXIT PARAGRAPH
    END-IF
    IF w-vl > 64
        PERFORM SET-TEXT
        EXIT PARAGRAPH
    END-IF
    MOVE SPACES TO w-up
    MOVE FUNCTION UPPER-CASE(g-heap(w-vs:w-vl)) TO w-up(1:w-vl)
    EVALUATE TRUE
        WHEN w-up(1:w-vl) = "TRUE" OR w-up(1:w-vl) = "ON" OR w-up(1:w-vl) = "YES"
            CALL "str_make" USING lit-one one-l vc
        WHEN w-up(1:w-vl) = "FALSE" OR w-up(1:w-vl) = "OFF" OR w-up(1:w-vl) = "NO"
             OR w-up(1:w-vl) = "NONE" OR w-up(1:w-vl) = "NULL"
            MOVE g-htop TO vc-h
            MOVE 0 TO vc-i
        WHEN OTHER
            PERFORM CONSTANT-WORD
    END-EVALUATE.

*> an identifier: a built-in or defined constant gives its value; any other
*> identifier is the text itself, except an all-capitals name, which may be a
*> constant this interpreter does not know: unsupported
CONSTANT-WORD.
    MOVE 1 TO w-idf
    MOVE 0 TO w-lowc
    MOVE g-heap(w-vs:1) TO w-cc
    IF NOT ((w-cc >= "A" AND w-cc <= "Z") OR (w-cc >= "a" AND w-cc <= "z") OR w-cc = "_")
        MOVE 0 TO w-idf
    END-IF
    PERFORM VARYING w-i FROM 0 BY 1 UNTIL w-i >= w-vl
        MOVE g-heap(w-vs + w-i:1) TO w-cc
        IF w-cc >= "a" AND w-cc <= "z"
            MOVE 1 TO w-lowc
        END-IF
        IF NOT ((w-cc >= "A" AND w-cc <= "Z") OR (w-cc >= "a" AND w-cc <= "z")
                OR (w-cc >= "0" AND w-cc <= "9") OR w-cc = "_")
            MOVE 0 TO w-idf
        END-IF
    END-PERFORM
    IF w-idf = 0
        PERFORM SET-TEXT
        EXIT PARAGRAPH
    END-IF
    MOVE SPACES TO w-word
    MOVE g-heap(w-vs:w-vl) TO w-word(1:w-vl)
    MOVE 0 TO w-found
    CALL "const_builtin" USING w-word cv w-found
    IF w-found = 0
        MOVE T-STRING TO kc-t
        MOVE w-vs TO kc-h
        MOVE w-vl TO kc-i
        CALL "arr_find" USING g-constarr kc w-slot
        IF w-slot NOT = 0
            MOVE e-val(w-slot) TO cv
            MOVE 1 TO w-found
        END-IF
    END-IF
    IF w-found = 1
        CALL "val_str" USING cv vc
    ELSE
        IF w-lowc = 0
            CALL "unsupported" USING "an ini value that may name a constant\"
            GOBACK
        END-IF
        PERFORM SET-TEXT
    END-IF.

*> vc: the text at w-vs of length w-vl (no copy)
SET-TEXT.
    MOVE T-STRING TO vc-t
    IF w-vl > 0
        MOVE w-vs TO vc-h
        MOVE w-vl TO vc-i
    ELSE
        MOVE g-htop TO vc-h
        MOVE 0 TO vc-i
    END-IF.

*> key[] = value: appends to the array at the key
*> a key that holds a value (not an array) is replaced by a new array, as PHP does
APPEND-VALUE.
    CALL "arr_find" USING w-cur nk w-slot
    MOVE 0 TO w-app-ok
    IF w-slot NOT = 0
        IF e-t(w-slot) = T-ARRAY
            MOVE 1 TO w-app-ok
            MOVE e-h(w-slot) TO w-sub
        END-IF
    END-IF
    IF w-app-ok = 0
        CALL "arr_alloc" USING w-sub
        MOVE T-ARRAY TO ac-t
        MOVE w-sub TO ac-h
        MOVE 0 TO ac-i
        CALL "arr_set" USING w-cur nk ac
    END-IF
    CALL "arr_append" USING w-sub vc w-st
    IF w-st NOT = 0
        CALL "unsupported" USING "an ini array that is full\"
        GOBACK
    END-IF.

*> key = value replaces whatever the key held, as PHP does
STORE-VALUE.
    CALL "arr_set" USING w-cur nk vc.

END PROGRAM ini_parse.
