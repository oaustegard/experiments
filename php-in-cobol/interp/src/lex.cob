>>SOURCE FORMAT IS FREE
*> Tokenizer: g-src -> g-tok. Token text lives in the string heap.
*> A double-quoted string or heredoc with interpolation becomes
*> ISTART (STR | PSTART expr-tokens PEND)* IEND.
IDENTIFICATION DIVISION.
PROGRAM-ID. lex_run.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 p        BINARY-LONG.
01 q        BINARY-LONG.
01 r        BINARY-LONG.
01 hc-ok   BINARY-LONG.
01 hc-end  BINARY-LONG.
01 n        BINARY-LONG.
01 ln       BINARY-LONG.
01 ns-p0     BINARY-LONG.
01 ns-pend   BINARY-LONG.
01 nm-qual   BINARY-LONG.
01 ns-fq     BINARY-LONG.
01 fq-k     BINARY-LONG.
01 sl       BINARY-LONG.
01 i        BINARY-LONG.
01 j        BINARY-LONG.
01 nl-cnt   BINARY-LONG.
01 msp      BINARY-LONG.
01 attr-fcc BINARY-LONG.
01 attr-empty BINARY-LONG.
01 mode-stk.
   05 md OCCURS 64 TIMES.
      10 md-kind   BINARY-LONG.   *> 1 html, 2 php, 3 string body, 4 {$ } expression
      10 md-quote  BINARY-LONG.   *> 1 double quote, 2 heredoc
      10 md-depth  BINARY-LONG.
      10 md-parts  BINARY-LONG.
      10 md-tok    BINARY-LONG.
      10 md-end    BINARY-LONG.
      10 md-indent BINARY-LONG.
      10 md-next   BINARY-LONG.
      10 md-nl     BINARY-LONG.   *> heredoc: 1 when the body has a line (closing line is not right after the header)
01 chr1       PIC X.
01 chr1n      REDEFINES chr1 BINARY-CHAR UNSIGNED.
01 nx       PIC X.
01 c2       PIC XX.
01 c3       PIC XXX.
01 lit      PIC X(1048576).
01 litn     BINARY-LONG.
01 em-type  BINARY-LONG.
01 em-off   BINARY-LONG.
01 em-len   BINARY-LONG.
01 op-text  PIC X(3).
01 op-len   BINARY-LONG.
01 word     PIC X(16).
01 wlen     BINARY-LONG.
01 is-name  BINARY-LONG.
01 hd-id    PIC X(64).
01 hd-len   BINARY-LONG.
01 hd-now   BINARY-LONG.
01 code1     BINARY-LONG.
01 digit    BINARY-LONG.
01 oct-bad  BINARY-LONG.
01 ks       BINARY-LONG.
01 byte1    BINARY-CHAR UNSIGNED.
01 byte1x   REDEFINES byte1 PIC X.
01 bad-msg   PIC X(128).
01 hexdig    PIC X(16) VALUE "0123456789ABCDEF".
*> brackets open at this point: the parser reports a bad one (see CHECK-BRACKET)
01 bk-n      BINARY-LONG.
01 bk-stk.
   05 bk-ent OCCURS 1000 TIMES.
      10 bk-ch   PIC X.
      10 bk-line BINARY-LONG.
01 bk-stop   BINARY-LONG.   *> 1 once a closing bracket is bad: lexing ends there
01 bk-num    PIC Z(8)9.

PROCEDURE DIVISION.
    MOVE 1 TO p ln
    MOVE g-srclen TO n
    MOVE 0 TO g-brerr-tok bk-n bk-stop
    MOVE 1 TO msp
    MOVE 1 TO md-kind(1)
    *> PHP CLI skips a first line that starts with "#!" (shebang), newline included
    IF n >= 2 AND g-src(1:2) = "#!"
        MOVE 1 TO i
        PERFORM UNTIL i > n OR g-src(i:1) = x"0A"
            ADD 1 TO i
        END-PERFORM
        IF i <= n
            ADD 1 TO i
            ADD 1 TO ln
        END-IF
        MOVE i TO p
    END-IF
    PERFORM UNTIL p > n AND md-kind(msp) NOT = 3
        EVALUATE md-kind(msp)
            WHEN 1 PERFORM LEX-HTML
            WHEN 3 PERFORM LEX-STRBODY
            WHEN OTHER PERFORM LEX-PHP
        END-EVALUATE
        IF g-halt NOT = 0 OR bk-stop NOT = 0 EXIT PERFORM END-IF
    END-PERFORM
    IF g-halt = 0 AND bk-stop = 0 AND bk-n > 0
        *> a bracket still open at the end: the parser fails at the end of input
        COMPUTE g-brerr-tok = g-ntok + 1
        PERFORM BUILD-UNCLOSED
    END-IF
    MOVE TK-EOF TO em-type
    MOVE 1 TO em-off
    MOVE 0 TO em-len
    PERFORM EMIT
    GOBACK.

LEX-HTML.
    MOVE p TO q
    PERFORM UNTIL q > n
        IF g-src(q:2) = "<?"
            IF g-src(q:3) = "<?=" OR FUNCTION LOWER-CASE(g-src(q:5)) = "<?php"
                EXIT PERFORM
            END-IF
        END-IF
        ADD 1 TO q
    END-PERFORM
    IF q > p
        COMPUTE sl = q - p
        MOVE TK-HTML TO em-type
        PERFORM SRC-TEXT
        PERFORM EMIT
        PERFORM VARYING i FROM p BY 1 UNTIL i >= q
            IF g-src(i:1) = x"0A" ADD 1 TO ln END-IF
        END-PERFORM
    END-IF
    MOVE q TO p
    IF p <= n
        IF g-src(p:3) = "<?="
            ADD 3 TO p
            MOVE TK-IDENT TO em-type
            MOVE "echo" TO lit(1:4)
            MOVE 4 TO litn
            PERFORM LIT-TEXT
            PERFORM EMIT
        ELSE
            ADD 5 TO p
            IF g-src(p:1) = x"0D" AND g-src(p + 1:1) = x"0A" ADD 1 TO p END-IF
            IF g-src(p:1) = x"0A" ADD 1 TO ln ADD 1 TO p
            ELSE IF g-src(p:1) = " " OR g-src(p:1) = x"09" ADD 1 TO p END-IF
            END-IF
        END-IF
        ADD 1 TO msp
        MOVE 2 TO md-kind(msp)
    END-IF.

LEX-PHP.
    MOVE g-src(p:1) TO chr1
    IF chr1 = " " OR chr1 = x"09" OR chr1 = x"0D"
        ADD 1 TO p
        EXIT PARAGRAPH
    END-IF
    IF chr1 = x"0A"
        ADD 1 TO p ADD 1 TO ln
        EXIT PARAGRAPH
    END-IF
    MOVE g-src(p:2) TO c2
    MOVE g-src(p:3) TO c3
    IF c2 = "?>"
        MOVE ";" TO op-text  MOVE 1 TO op-len
        PERFORM EMIT-OP
        ADD 2 TO p
        IF g-src(p:1) = x"0D" ADD 1 TO p END-IF
        IF g-src(p:1) = x"0A" ADD 1 TO p ADD 1 TO ln END-IF
        SUBTRACT 1 FROM msp
        EXIT PARAGRAPH
    END-IF
    IF c2 = "//" OR (chr1 = "#" AND c2 NOT = "#[")
        PERFORM UNTIL p > n OR g-src(p:1) = x"0A" OR g-src(p:2) = "?>"
            ADD 1 TO p
        END-PERFORM
        EXIT PARAGRAPH
    END-IF
    IF c2 = "/*"
        ADD 2 TO p
        PERFORM UNTIL p > n OR g-src(p:2) = "*/"
            IF g-src(p:1) = x"0A" ADD 1 TO ln END-IF
            ADD 1 TO p
        END-PERFORM
        ADD 2 TO p
        EXIT PARAGRAPH
    END-IF
    IF c2 = "#["
        *> attributes are skipped, but the class reader needs to know this one
        MOVE p TO q
        ADD 2 TO q
        PERFORM UNTIL q > n OR (g-src(q:1) NOT = " " AND g-src(q:1) NOT = "\")
            ADD 1 TO q
        END-PERFORM
        IF g-src(q:22) = "AllowDynamicProperties"
            MOVE TK-IDENT TO em-type
            MOVE "__allow_dynamic__" TO lit(1:17)
            MOVE 17 TO litn
            PERFORM LIT-TEXT
            PERFORM EMIT
        END-IF
        IF g-src(q:20) = "ReturnTypeWillChange"
            MOVE TK-IDENT TO em-type
            MOVE "__rtwc__" TO lit(1:8)
            MOVE 8 TO litn
            PERFORM LIT-TEXT
            PERFORM EMIT
        END-IF
        MOVE 1 TO j
        ADD 2 TO p
        MOVE 0 TO attr-fcc attr-empty
        PERFORM UNTIL p > n OR j = 0
            EVALUATE g-src(p:1)
                WHEN "[" ADD 1 TO j
                WHEN "]" SUBTRACT 1 FROM j
                WHEN x"0A" ADD 1 TO ln
            END-EVALUATE
            *> a first-class callable argument, Foo(...), cannot be built at compile time
            IF attr-fcc = 0 AND p + 4 <= n AND g-src(p:5) = "(...)"
                MOVE 1 TO attr-fcc
            END-IF
            *> an empty array element: "[," or ",," (a trailing "," before "]" is legal)
            IF attr-empty = 0 AND (g-src(p:1) = "[" OR g-src(p:1) = ",")
                MOVE p TO q
                ADD 1 TO q
                PERFORM UNTIL q > n OR (g-src(q:1) NOT = " " AND g-src(q:1) NOT = x"09"
                        AND g-src(q:1) NOT = x"0A")
                    ADD 1 TO q
                END-PERFORM
                IF q <= n AND g-src(q:1) = ","
                    MOVE 1 TO attr-empty
                END-IF
            END-IF
            ADD 1 TO p
        END-PERFORM
        IF attr-empty = 1 AND attr-fcc = 0
            CALL "rt_message" USING "Fatal error\" "Cannot use empty array elements in arrays\" ln
            MOVE 1 TO g-halt
            MOVE 255 TO g-exit
        END-IF
        IF attr-fcc = 1
            *> PHP reports the line of the declaration the attribute is on
            PERFORM UNTIL p > n OR (g-src(p:1) NOT = " " AND g-src(p:1) NOT = x"09"
                    AND g-src(p:1) NOT = x"0A" AND g-src(p:1) NOT = x"0D")
                IF g-src(p:1) = x"0A" ADD 1 TO ln END-IF
                ADD 1 TO p
            END-PERFORM
            CALL "rt_message" USING "Fatal error\" "Cannot create Closure as attribute argument\" ln
            MOVE 1 TO g-halt
            MOVE 255 TO g-exit
        END-IF
        EXIT PARAGRAPH
    END-IF
    IF chr1 = "$"
        MOVE g-src(p + 1:1) TO chr1
        PERFORM CHECK-NAME-START
        IF is-name = 1
            ADD 1 TO p
            MOVE p TO q
            PERFORM SCAN-NAME
            COMPUTE sl = q - p
            MOVE TK-VAR TO em-type
            PERFORM SRC-TEXT
            PERFORM EMIT
            MOVE q TO p
        ELSE
            MOVE "$" TO op-text  MOVE 1 TO op-len
            PERFORM EMIT-OP
            ADD 1 TO p
        END-IF
        EXIT PARAGRAPH
    END-IF
    IF (chr1 >= "0" AND chr1 <= "9")
            OR (chr1 = "." AND g-src(p + 1:1) >= "0" AND g-src(p + 1:1) <= "9")
        PERFORM LEX-NUMBER
        EXIT PARAGRAPH
    END-IF
    PERFORM CHECK-NAME-START
    IF is-name = 1 OR chr1 = "\"
        *> b"..." binary string prefix
        IF (chr1 = "b" OR chr1 = "B") AND (g-src(p + 1:1) = '"' OR g-src(p + 1:1) = "'")
            ADD 1 TO p
            EXIT PARAGRAPH
        END-IF
        MOVE p TO q
        PERFORM UNTIL q > n
            MOVE g-src(q:1) TO chr1
            IF chr1 = "\"
                ADD 1 TO q
            ELSE
                PERFORM CHECK-NAME-CHAR
                IF is-name = 0 EXIT PERFORM END-IF
                ADD 1 TO q
            END-IF
        END-PERFORM
        IF q > p + 1 AND g-src(q - 1:1) = "\"
            *> a group prefix (Foo\Bar\{...}): the last name, then the separator
            COMPUTE j = q - 2
            MOVE j TO i
            PERFORM UNTIL i <= p
                IF g-src(i - 1:1) = "\" EXIT PERFORM END-IF
                SUBTRACT 1 FROM i
            END-PERFORM
            IF j >= i
                MOVE i TO p
                COMPUTE sl = j - i + 1
                MOVE TK-IDENT TO em-type
                PERFORM SRC-TEXT
                PERFORM EMIT
            END-IF
            MOVE "\" TO op-text  MOVE 1 TO op-len
            PERFORM EMIT-OP
            MOVE q TO p
            EXIT PARAGRAPH
        END-IF
        IF q = p + 1 AND g-src(p:1) = "\"
            *> a namespace separator with no name after it: an operator token
            MOVE "\" TO op-text  MOVE 1 TO op-len
            PERFORM EMIT-OP
            ADD 1 TO p
            EXIT PARAGRAPH
        END-IF
        MOVE p TO ns-p0
        *> strip a leading namespace separator, keep only the last segment
        PERFORM VARYING i FROM q BY -1 UNTIL i <= p
            IF g-src(i - 1:1) = "\" EXIT PERFORM END-IF
        END-PERFORM
        *> written with a namespace (\A\b or A\b): the token says so
        MOVE 0 TO nm-qual
        IF i > p MOVE 1 TO nm-qual END-IF
        IF i > p AND g-src(i - 1:1) = "\"
            *> \name( is a call to the global function: keep the leading
            *> separator on the token so the call does not pick a same-named
            *> function declared in a namespace
            MOVE q TO fq-k
            PERFORM UNTIL fq-k > n OR g-src(fq-k:1) NOT = " "
                ADD 1 TO fq-k
            END-PERFORM
            IF i - 1 = p AND fq-k <= n AND g-src(fq-k:1) = "("
                CONTINUE
            ELSE
                MOVE i TO p
            END-IF
        END-IF
        COMPUTE sl = q - p
        IF sl = 15 AND FUNCTION UPPER-CASE(g-src(p:sl)) = "__HALT_COMPILER"
            PERFORM FIND-HALT-END
            IF hc-ok = 1
                *> the script ends here: what follows is data for the program
                MOVE 1 TO g-hc-set
                COMPUTE g-hc-off = hc-end - 1
                COMPUTE p = n + 1
                EXIT PARAGRAPH
            END-IF
        END-IF
        IF sl > 0
            MOVE TK-IDENT TO em-type
            IF ns-pend = 1
                *> the name after `namespace` is kept whole
                MOVE ns-p0 TO p
                COMPUTE sl = q - ns-p0
            END-IF
            MOVE 0 TO ns-pend
            IF sl = 9 AND FUNCTION UPPER-CASE(g-src(p:sl)) = "NAMESPACE"
                MOVE 1 TO ns-pend
            END-IF
            PERFORM SRC-TEXT
            MOVE nm-qual TO ns-fq
            PERFORM EMIT
        END-IF
        MOVE q TO p
        EXIT PARAGRAPH
    END-IF
    IF chr1 = "'"
        PERFORM LEX-SQ
        EXIT PARAGRAPH
    END-IF
    IF chr1 = '"'
        ADD 1 TO p
        MOVE TK-ISTART TO em-type
        MOVE 1 TO em-off
        MOVE 0 TO em-len
        PERFORM EMIT
        ADD 1 TO msp
        MOVE 3 TO md-kind(msp)
        MOVE 1 TO md-quote(msp)
        MOVE 0 TO md-parts(msp) md-indent(msp) md-end(msp)
        MOVE g-ntok TO md-tok(msp)
        MOVE 0 TO litn
        EXIT PARAGRAPH
    END-IF
    IF c3 = "<<<"
        PERFORM LEX-HEREDOC
        EXIT PARAGRAPH
    END-IF
    IF chr1 = "("
        COMPUTE q = p + 1
        PERFORM UNTIL g-src(q:1) NOT = " " AND g-src(q:1) NOT = x"09"
            ADD 1 TO q
        END-PERFORM
        MOVE SPACES TO word
        MOVE 0 TO wlen
        PERFORM UNTIL wlen > 10
            MOVE g-src(q:1) TO chr1
            IF (chr1 >= "a" AND chr1 <= "z") OR (chr1 >= "A" AND chr1 <= "Z")
                ADD 1 TO wlen
                MOVE chr1 TO word(wlen:1)
                ADD 1 TO q
            ELSE
                EXIT PERFORM
            END-IF
        END-PERFORM
        PERFORM UNTIL g-src(q:1) NOT = " " AND g-src(q:1) NOT = x"09"
            ADD 1 TO q
        END-PERFORM
        IF g-src(q:1) = ")" AND wlen > 0
            MOVE FUNCTION LOWER-CASE(word) TO word
            EVALUATE word
                WHEN "int" WHEN "integer" MOVE "int" TO word
                WHEN "bool" WHEN "boolean" MOVE "bool" TO word
                WHEN "float" WHEN "double" WHEN "real" MOVE "float" TO word
                WHEN "string" WHEN "binary" MOVE "string" TO word
                WHEN "array" CONTINUE
                WHEN "object" CONTINUE
                WHEN "unset" CONTINUE
                WHEN OTHER MOVE SPACES TO word
            END-EVALUATE
            IF word NOT = SPACES
                MOVE FUNCTION TRIM(word) TO lit
                COMPUTE litn = FUNCTION LENGTH(FUNCTION TRIM(word))
                MOVE TK-CAST TO em-type
                PERFORM LIT-TEXT
                PERFORM EMIT
                COMPUTE p = q + 1
                EXIT PARAGRAPH
            END-IF
        END-IF
        MOVE g-src(p:1) TO chr1
    END-IF
    IF md-kind(msp) = 4
        IF chr1 = "{"
            ADD 1 TO md-depth(msp)
        END-IF
        IF chr1 = "}"
            IF md-depth(msp) = 0
                ADD 1 TO p
                MOVE TK-PEND TO em-type
                MOVE 1 TO em-off
                MOVE 0 TO em-len
                PERFORM EMIT
                SUBTRACT 1 FROM msp
                EXIT PARAGRAPH
            ELSE
                SUBTRACT 1 FROM md-depth(msp)
            END-IF
        END-IF
    END-IF
    IF chr1 < x"20" OR chr1 = x"7F"
        *> a control character is no token: PHP's "unexpected character"
        MOVE chr1n TO code1
        DIVIDE code1 BY 16 GIVING digit REMAINDER ks
        MOVE SPACES TO bad-msg
        STRING "syntax error, unexpected character 0x"
               hexdig(digit + 1:1) hexdig(ks + 1:1) "\"
               DELIMITED BY SIZE INTO bad-msg
        CALL "err_parse_msg" USING ln bad-msg
        EXIT PARAGRAPH
    END-IF
    EVALUATE TRUE
        WHEN c3 = "===" OR c3 = "!==" OR c3 = "<=>" OR c3 = "**=" OR c3 = "??="
                OR c3 = "<<=" OR c3 = ">>=" OR c3 = "..." OR c3 = "?->"
            MOVE c3 TO op-text MOVE 3 TO op-len
        WHEN c2 = "==" OR c2 = "!=" OR c2 = "<>" OR c2 = "<=" OR c2 = ">=" OR c2 = "&&"
                OR c2 = "||" OR c2 = "++" OR c2 = "--" OR c2 = "+=" OR c2 = "-="
                OR c2 = "*=" OR c2 = "/=" OR c2 = ".=" OR c2 = "%=" OR c2 = "&="
                OR c2 = "|=" OR c2 = "^=" OR c2 = "->" OR c2 = "=>" OR c2 = "::"
                OR c2 = "??" OR c2 = "**" OR c2 = "<<" OR c2 = ">>"
            MOVE c2 TO op-text MOVE 2 TO op-len
        WHEN OTHER
            MOVE chr1 TO op-text MOVE 1 TO op-len
    END-EVALUATE
    PERFORM EMIT-OP
    ADD op-len TO p.

*> __HALT_COMPILER ( ) ; with blanks allowed: hc-end is the byte after the ;
FIND-HALT-END.
    MOVE 0 TO hc-ok
    MOVE q TO r
    PERFORM SKIP-BLANKS-R
    IF g-src(r:1) = "("
        ADD 1 TO r
        PERFORM SKIP-BLANKS-R
        IF g-src(r:1) = ")"
            ADD 1 TO r
            PERFORM SKIP-BLANKS-R
            IF g-src(r:1) = ";"
                ADD 1 TO r
                MOVE r TO hc-end
                MOVE 1 TO hc-ok
            END-IF
        END-IF
    END-IF.

SKIP-BLANKS-R.
    PERFORM UNTIL r > n OR (g-src(r:1) NOT = " " AND g-src(r:1) NOT = x"09"
            AND g-src(r:1) NOT = x"0A" AND g-src(r:1) NOT = x"0D")
        ADD 1 TO r
    END-PERFORM.

LEX-NUMBER.
    MOVE 0 TO litn
    MOVE TK-INT TO em-type
    IF g-src(p:2) = "0x" OR g-src(p:2) = "0X" OR g-src(p:2) = "0b" OR g-src(p:2) = "0B"
            OR g-src(p:2) = "0o" OR g-src(p:2) = "0O"
        MOVE g-src(p:2) TO lit(1:2)
        MOVE 2 TO litn
        ADD 2 TO p
        PERFORM UNTIL p > n
            MOVE g-src(p:1) TO chr1
            IF (chr1 >= "0" AND chr1 <= "9") OR (chr1 >= "a" AND chr1 <= "f")
                    OR (chr1 >= "A" AND chr1 <= "F")
                PERFORM LIT-ADD
                ADD 1 TO p
            ELSE IF chr1 = "_" AND (g-src(p - 1:1) >= "0" AND g-src(p - 1:1) <= "9"
                    OR g-src(p - 1:1) >= "a" AND g-src(p - 1:1) <= "f"
                    OR g-src(p - 1:1) >= "A" AND g-src(p - 1:1) <= "F")
                    AND (g-src(p + 1:1) >= "0" AND g-src(p + 1:1) <= "9"
                    OR g-src(p + 1:1) >= "a" AND g-src(p + 1:1) <= "f"
                    OR g-src(p + 1:1) >= "A" AND g-src(p + 1:1) <= "F")
                ADD 1 TO p
            ELSE EXIT PERFORM
            END-IF END-IF
        END-PERFORM
    ELSE
        PERFORM SCAN-DIGITS
        IF g-src(p:1) = "." AND g-src(p + 1:1) NOT = "."
            MOVE TK-FLOAT TO em-type
            MOVE "." TO chr1
            PERFORM LIT-ADD
            ADD 1 TO p
            PERFORM SCAN-DIGITS
        END-IF
        IF (g-src(p:1) = "e" OR g-src(p:1) = "E") AND
               ((g-src(p + 1:1) >= "0" AND g-src(p + 1:1) <= "9") OR
                ((g-src(p + 1:1) = "+" OR g-src(p + 1:1) = "-") AND
                 g-src(p + 2:1) >= "0" AND g-src(p + 2:1) <= "9"))
            MOVE TK-FLOAT TO em-type
            MOVE "e" TO chr1
            PERFORM LIT-ADD
            ADD 1 TO p
            MOVE g-src(p:1) TO chr1
            IF chr1 = "+" OR chr1 = "-" PERFORM LIT-ADD ADD 1 TO p END-IF
            PERFORM SCAN-DIGITS
        END-IF
    END-IF
    *> a decimal integer with a leading 0 is octal: 8 and 9 are not digits there
    IF em-type = TK-INT AND litn > 1 AND lit(1:1) = "0"
            AND lit(2:1) >= "0" AND lit(2:1) <= "9"
        MOVE 0 TO oct-bad
        INSPECT lit(1:litn) TALLYING oct-bad FOR ALL "8" ALL "9"
        IF oct-bad > 0
            CALL "rt_message" USING "Parse error\" "Invalid numeric literal\" ln
            MOVE 1 TO g-halt
            MOVE 255 TO g-exit
            EXIT PARAGRAPH
        END-IF
    END-IF
    PERFORM LIT-TEXT
    PERFORM EMIT.

SCAN-DIGITS.
    PERFORM UNTIL p > n
        MOVE g-src(p:1) TO chr1
        IF chr1 >= "0" AND chr1 <= "9"
            PERFORM LIT-ADD
            ADD 1 TO p
        ELSE IF chr1 = "_" AND g-src(p - 1:1) >= "0" AND g-src(p - 1:1) <= "9"
                AND g-src(p + 1:1) >= "0" AND g-src(p + 1:1) <= "9"
            ADD 1 TO p
        ELSE EXIT PERFORM
        END-IF END-IF
    END-PERFORM.

LEX-SQ.
    ADD 1 TO p
    MOVE 0 TO litn
    PERFORM UNTIL p > n
        MOVE g-src(p:1) TO chr1
        IF chr1 = "'" EXIT PERFORM END-IF
        IF chr1 = "\"
            MOVE g-src(p + 1:1) TO nx
            IF nx = "'" OR nx = "\"
                MOVE nx TO chr1
                ADD 1 TO p
            END-IF
        END-IF
        IF chr1 = x"0A" ADD 1 TO ln END-IF
        PERFORM LIT-ADD
        ADD 1 TO p
    END-PERFORM
    ADD 1 TO p
    MOVE TK-STR TO em-type
    PERFORM LIT-TEXT
    PERFORM EMIT.

LEX-HEREDOC.
    ADD 3 TO p
    PERFORM UNTIL g-src(p:1) NOT = " " AND g-src(p:1) NOT = x"09"
        ADD 1 TO p
    END-PERFORM
    MOVE 0 TO hd-now
    MOVE g-src(p:1) TO nx
    IF nx = "'" MOVE 1 TO hd-now ADD 1 TO p END-IF
    IF nx = '"' ADD 1 TO p END-IF
    MOVE p TO q
    PERFORM SCAN-NAME
    COMPUTE hd-len = q - p
    IF hd-len < 1 OR hd-len > 60
        CALL "err_parse" USING ln
        EXIT PARAGRAPH
    END-IF
    MOVE SPACES TO hd-id
    MOVE g-src(p:hd-len) TO hd-id(1:hd-len)
    MOVE q TO p
    PERFORM UNTIL p > n OR g-src(p:1) = x"0A"
        ADD 1 TO p
    END-PERFORM
    ADD 1 TO p ADD 1 TO ln
    *> find the closing identifier: a line "<ws>ID" not followed by a name char
    MOVE p TO q
    MOVE 0 TO ks
    PERFORM UNTIL q > n
        MOVE q TO r
        PERFORM UNTIL g-src(r:1) NOT = " " AND g-src(r:1) NOT = x"09"
            ADD 1 TO r
        END-PERFORM
        IF g-src(r:hd-len) = hd-id(1:hd-len)
            MOVE g-src(r + hd-len:1) TO chr1
            PERFORM CHECK-NAME-CHAR
            IF is-name = 0
                MOVE 1 TO ks
                EXIT PERFORM
            END-IF
        END-IF
        PERFORM UNTIL q > n OR g-src(q:1) = x"0A"
            ADD 1 TO q
        END-PERFORM
        ADD 1 TO q
    END-PERFORM
    IF ks = 0
        CALL "err_parse" USING ln
        EXIT PARAGRAPH
    END-IF
    *> q = start of closing line, r = start of the closing identifier
    *> the closing indentation may use tabs or spaces, not both
    MOVE 0 TO oct-bad
    MOVE 0 TO j
    IF r > q
        INSPECT g-src(q:r - q) TALLYING oct-bad FOR ALL " "
        INSPECT g-src(q:r - q) TALLYING j FOR ALL x"09"
    END-IF
    IF oct-bad > 0 AND j > 0
        MOVE SPACES TO bad-msg
        STRING "Invalid indentation - tabs and spaces cannot be mixed\"
               DELIMITED BY SIZE INTO bad-msg
        CALL "err_parse_msg" USING ln bad-msg
        EXIT PARAGRAPH
    END-IF
    ADD 1 TO msp
    MOVE 3 TO md-kind(msp)
    MOVE 2 TO md-quote(msp)
    MOVE 0 TO md-parts(msp)
    COMPUTE md-indent(msp) = r - q
    COMPUTE md-next(msp) = r + hd-len
    IF q > p MOVE 1 TO md-nl(msp) ELSE MOVE 0 TO md-nl(msp) END-IF
    *> body ends before the newline that precedes the closing line
    COMPUTE i = q - 1
    IF i >= p AND g-src(i:1) = x"0A" SUBTRACT 1 FROM i END-IF
    IF i >= p AND g-src(i:1) = x"0D" SUBTRACT 1 FROM i END-IF
    COMPUTE md-end(msp) = i + 1
    IF md-end(msp) < p MOVE p TO md-end(msp) END-IF
    PERFORM SKIP-INDENT
    MOVE 0 TO litn
    IF hd-now = 1
        *> nowdoc: take the body verbatim
        PERFORM UNTIL p >= md-end(msp)
            MOVE g-src(p:1) TO chr1
            PERFORM LIT-ADD
            ADD 1 TO p
            IF chr1 = x"0A" ADD 1 TO ln PERFORM SKIP-INDENT END-IF
        END-PERFORM
        MOVE TK-STR TO em-type
        PERFORM LIT-TEXT
        PERFORM EMIT
        IF md-nl(msp) = 1 ADD 1 TO ln END-IF
        MOVE md-next(msp) TO p
        SUBTRACT 1 FROM msp
    ELSE
        MOVE TK-ISTART TO em-type
        MOVE 1 TO em-off
        MOVE 0 TO em-len
        PERFORM EMIT
        MOVE g-ntok TO md-tok(msp)
    END-IF.

SKIP-INDENT.
    MOVE md-indent(msp) TO j
    PERFORM UNTIL j <= 0 OR p >= md-end(msp)
        IF g-src(p:1) NOT = " " AND g-src(p:1) NOT = x"09" EXIT PERFORM END-IF
        ADD 1 TO p
        SUBTRACT 1 FROM j
    END-PERFORM.

*> body of a double-quoted string or heredoc
LEX-STRBODY.
    IF p > n OR (md-quote(msp) = 2 AND p >= md-end(msp))
        PERFORM CLOSE-STR
        EXIT PARAGRAPH
    END-IF
    MOVE g-src(p:1) TO chr1
    IF chr1 = '"' AND md-quote(msp) = 1
        PERFORM CLOSE-STR
        EXIT PARAGRAPH
    END-IF
    IF chr1 = "\"
        PERFORM LEX-ESCAPE
        EXIT PARAGRAPH
    END-IF
    IF chr1 = "$"
        MOVE g-src(p + 1:1) TO chr1
        PERFORM CHECK-NAME-START
        IF is-name = 1
            PERFORM FLUSH-LIT
            PERFORM SIMPLE-INTERP
            EXIT PARAGRAPH
        END-IF
        IF chr1 = "{"
            *> ${name}
            PERFORM FLUSH-LIT
            ADD 2 TO p
            PERFORM EMIT-PSTART
            MOVE p TO q
            PERFORM SCAN-NAME
            COMPUTE sl = q - p
            MOVE TK-VAR TO em-type
            PERFORM SRC-TEXT
            PERFORM EMIT
            MOVE q TO p
            IF g-src(p:1) = "}" ADD 1 TO p END-IF
            PERFORM EMIT-PEND
            EXIT PARAGRAPH
        END-IF
        MOVE "$" TO chr1
        PERFORM LIT-ADD
        ADD 1 TO p
        EXIT PARAGRAPH
    END-IF
    IF chr1 = "{" AND g-src(p + 1:1) = "$"
        PERFORM FLUSH-LIT
        ADD 1 TO p
        PERFORM EMIT-PSTART
        ADD 1 TO msp
        MOVE 4 TO md-kind(msp)
        MOVE 0 TO md-depth(msp)
        EXIT PARAGRAPH
    END-IF
    PERFORM LIT-ADD
    ADD 1 TO p
    IF chr1 = x"0A"
        ADD 1 TO ln
        IF md-quote(msp) = 2 PERFORM SKIP-INDENT END-IF
    END-IF.

CLOSE-STR.
    IF md-parts(msp) = 0
        MOVE md-tok(msp) TO i
        PERFORM LIT-TEXT
        MOVE TK-STR TO tk-type(i)
        MOVE em-off TO tk-off(i)
        MOVE em-len TO tk-len(i)
    ELSE
        PERFORM FLUSH-LIT
        MOVE TK-IEND TO em-type
        MOVE 1 TO em-off
        MOVE 0 TO em-len
        PERFORM EMIT
    END-IF
    IF md-quote(msp) = 1
        ADD 1 TO p
    ELSE
        IF md-nl(msp) = 1 ADD 1 TO ln END-IF
        MOVE md-next(msp) TO p
    END-IF
    SUBTRACT 1 FROM msp.

FLUSH-LIT.
    MOVE 1 TO md-parts(msp)
    IF litn > 0
        MOVE TK-STR TO em-type
        PERFORM LIT-TEXT
        PERFORM EMIT
        MOVE 0 TO litn
    END-IF.

EMIT-PSTART.
    MOVE TK-PSTART TO em-type
    MOVE 1 TO em-off
    MOVE 0 TO em-len
    PERFORM EMIT.

EMIT-PEND.
    MOVE TK-PEND TO em-type
    MOVE 1 TO em-off
    MOVE 0 TO em-len
    PERFORM EMIT.

*> "$name", "$name[idx]" and "$name->prop"
SIMPLE-INTERP.
    ADD 1 TO p
    PERFORM EMIT-PSTART
    MOVE p TO q
    PERFORM SCAN-NAME
    COMPUTE sl = q - p
    MOVE TK-VAR TO em-type
    PERFORM SRC-TEXT
    PERFORM EMIT
    MOVE q TO p
    IF g-src(p:1) = "["
        MOVE "[" TO op-text MOVE 1 TO op-len
        PERFORM EMIT-OP
        ADD 1 TO p
        MOVE g-src(p:1) TO chr1
        IF chr1 = "$"
            ADD 1 TO p
            MOVE p TO q
            PERFORM SCAN-NAME
            COMPUTE sl = q - p
            MOVE TK-VAR TO em-type
            PERFORM SRC-TEXT
            PERFORM EMIT
            MOVE q TO p
        ELSE IF chr1 = "-" OR (chr1 >= "0" AND chr1 <= "9")
            MOVE 0 TO litn
            IF chr1 = "-" PERFORM LIT-ADD ADD 1 TO p END-IF
            PERFORM SCAN-DIGITS
            MOVE TK-INT TO em-type
            IF lit(1:1) = "-" MOVE TK-STR TO em-type END-IF
            PERFORM LIT-TEXT
            PERFORM EMIT
            MOVE 0 TO litn
        ELSE IF chr1 = "'"
            PERFORM LEX-SQ
            MOVE 0 TO litn
        ELSE
            MOVE p TO q
            PERFORM SCAN-NAME
            COMPUTE sl = q - p
            MOVE TK-STR TO em-type
            PERFORM SRC-TEXT
            PERFORM EMIT
            MOVE q TO p
        END-IF END-IF END-IF
        IF g-src(p:1) = "]"
            MOVE "]" TO op-text MOVE 1 TO op-len
            PERFORM EMIT-OP
            ADD 1 TO p
        END-IF
    ELSE IF g-src(p:2) = "->"
        MOVE g-src(p + 2:1) TO chr1
        PERFORM CHECK-NAME-START
        IF is-name = 1
            MOVE "->" TO op-text MOVE 2 TO op-len
            PERFORM EMIT-OP
            ADD 2 TO p
            MOVE p TO q
            PERFORM SCAN-NAME
            COMPUTE sl = q - p
            MOVE TK-IDENT TO em-type
            PERFORM SRC-TEXT
            PERFORM EMIT
            MOVE q TO p
        END-IF
    END-IF END-IF
    PERFORM EMIT-PEND
    MOVE 0 TO litn.

LEX-ESCAPE.
    *> a backslash that ends a heredoc body is literal (the next byte is outside it)
    IF md-quote(msp) = 2 AND p + 1 >= md-end(msp)
        MOVE "\" TO chr1 PERFORM LIT-ADD
        ADD 1 TO p
        EXIT PARAGRAPH
    END-IF
    MOVE g-src(p + 1:1) TO nx
    ADD 2 TO p
    EVALUATE nx
        WHEN "n" MOVE x"0A" TO chr1 PERFORM LIT-ADD
        WHEN "t" MOVE x"09" TO chr1 PERFORM LIT-ADD
        WHEN "r" MOVE x"0D" TO chr1 PERFORM LIT-ADD
        WHEN "v" MOVE x"0B" TO chr1 PERFORM LIT-ADD
        WHEN "e" MOVE x"1B" TO chr1 PERFORM LIT-ADD
        WHEN "f" MOVE x"0C" TO chr1 PERFORM LIT-ADD
        WHEN "\" MOVE "\" TO chr1 PERFORM LIT-ADD
        WHEN "$" MOVE "$" TO chr1 PERFORM LIT-ADD
        WHEN '"'
            IF md-quote(msp) = 2 MOVE "\" TO chr1 PERFORM LIT-ADD END-IF
            MOVE '"' TO chr1 PERFORM LIT-ADD
        WHEN "x"
            MOVE 0 TO code1
            MOVE 0 TO j
            PERFORM UNTIL j >= 2
                MOVE g-src(p:1) TO chr1
                PERFORM HEXVAL
                IF digit < 0 EXIT PERFORM END-IF
                COMPUTE code1 = code1 * 16 + digit
                ADD 1 TO p
                ADD 1 TO j
            END-PERFORM
            IF j = 0
                MOVE "\" TO chr1 PERFORM LIT-ADD
                MOVE "x" TO chr1 PERFORM LIT-ADD
            ELSE
                MOVE code1 TO byte1
                MOVE byte1x TO chr1
                PERFORM LIT-ADD
            END-IF
        WHEN "u"
            IF g-src(p:1) = "{"
                ADD 1 TO p
                MOVE 0 TO code1
                MOVE 0 TO j
                PERFORM UNTIL p > n OR g-src(p:1) = "}"
                    MOVE g-src(p:1) TO chr1
                    PERFORM HEXVAL
                    IF digit < 0 EXIT PERFORM END-IF
                    IF code1 <= 1114111
                        COMPUTE code1 = code1 * 16 + digit
                    END-IF
                    ADD 1 TO p
                    ADD 1 TO j
                END-PERFORM
                IF j = 0 OR p > n
                    PERFORM BAD-UTF8
                ELSE
                    IF g-src(p:1) NOT = "}"
                        PERFORM BAD-UTF8
                    ELSE
                        IF code1 > 1114111
                            PERFORM BAD-TOOBIG
                        ELSE
                            ADD 1 TO p
                            PERFORM PUT-UTF8
                        END-IF
                    END-IF
                END-IF
            ELSE
                MOVE "\" TO chr1 PERFORM LIT-ADD
                MOVE "u" TO chr1 PERFORM LIT-ADD
            END-IF
        WHEN OTHER
            IF nx >= "0" AND nx <= "7"
                SUBTRACT 1 FROM p
                MOVE 0 TO code1
                MOVE 0 TO j
                PERFORM UNTIL j >= 3
                    MOVE g-src(p:1) TO chr1
                    IF chr1 < "0" OR chr1 > "7" EXIT PERFORM END-IF
                    MOVE chr1 TO nx
                    COMPUTE code1 = code1 * 8 + FUNCTION NUMVAL(nx)
                    ADD 1 TO p
                    ADD 1 TO j
                END-PERFORM
                COMPUTE code1 = FUNCTION MOD(code1, 256)
                MOVE code1 TO byte1
                MOVE byte1x TO chr1
                PERFORM LIT-ADD
            ELSE
                MOVE "\" TO chr1 PERFORM LIT-ADD
                MOVE nx TO chr1 PERFORM LIT-ADD
                IF nx = x"0A" ADD 1 TO ln END-IF
            END-IF
    END-EVALUATE.

*> invalid \u{...}: PHP's parse error, then stop as err_parse does
BAD-UTF8.
    CALL "rt_message" USING "Parse error\" "Invalid UTF-8 codepoint escape sequence\" ln
    MOVE 1 TO g-halt
    MOVE 255 TO g-exit.

BAD-TOOBIG.
    CALL "rt_message" USING "Parse error\"
        "Invalid UTF-8 codepoint escape sequence: Codepoint too large\" ln
    MOVE 1 TO g-halt
    MOVE 255 TO g-exit.

PUT-UTF8.
    IF code1 < 128
        MOVE code1 TO byte1 MOVE byte1x TO chr1 PERFORM LIT-ADD
    ELSE IF code1 < 2048
        COMPUTE byte1 = 192 + (code1 / 64)
        MOVE byte1x TO chr1 PERFORM LIT-ADD
        COMPUTE byte1 = 128 + FUNCTION MOD(code1, 64)
        MOVE byte1x TO chr1 PERFORM LIT-ADD
    ELSE IF code1 < 65536
        COMPUTE byte1 = 224 + (code1 / 4096)
        MOVE byte1x TO chr1 PERFORM LIT-ADD
        COMPUTE byte1 = 128 + FUNCTION MOD(code1 / 64, 64)
        MOVE byte1x TO chr1 PERFORM LIT-ADD
        COMPUTE byte1 = 128 + FUNCTION MOD(code1, 64)
        MOVE byte1x TO chr1 PERFORM LIT-ADD
    ELSE
        COMPUTE byte1 = 240 + (code1 / 262144)
        MOVE byte1x TO chr1 PERFORM LIT-ADD
        COMPUTE byte1 = 128 + FUNCTION MOD(code1 / 4096, 64)
        MOVE byte1x TO chr1 PERFORM LIT-ADD
        COMPUTE byte1 = 128 + FUNCTION MOD(code1 / 64, 64)
        MOVE byte1x TO chr1 PERFORM LIT-ADD
        COMPUTE byte1 = 128 + FUNCTION MOD(code1, 64)
        MOVE byte1x TO chr1 PERFORM LIT-ADD
    END-IF END-IF END-IF.

HEXVAL.
    MOVE -1 TO digit
    IF chr1 >= "0" AND chr1 <= "9"
        COMPUTE digit = chr1n - 48
    ELSE IF chr1 >= "a" AND chr1 <= "f"
        COMPUTE digit = chr1n - 87
    ELSE IF chr1 >= "A" AND chr1 <= "F"
        COMPUTE digit = chr1n - 55
    END-IF END-IF END-IF.

CHECK-NAME-START.
    MOVE 0 TO is-name
    IF (chr1 >= "a" AND chr1 <= "z") OR (chr1 >= "A" AND chr1 <= "Z") OR chr1 = "_" OR chr1 >= x"80"
        MOVE 1 TO is-name
    END-IF.

CHECK-NAME-CHAR.
    PERFORM CHECK-NAME-START
    IF chr1 >= "0" AND chr1 <= "9" MOVE 1 TO is-name END-IF.

*> q starts at a name; advances q past it
SCAN-NAME.
    PERFORM UNTIL q > n
        MOVE g-src(q:1) TO chr1
        PERFORM CHECK-NAME-CHAR
        IF is-name = 0 EXIT PERFORM END-IF
        ADD 1 TO q
    END-PERFORM.

LIT-ADD.
    IF litn < 1048576
        ADD 1 TO litn
        MOVE chr1 TO lit(litn:1)
    END-IF.

*> copy g-src(p:sl) into the heap
SRC-TEXT.
    MOVE g-htop TO em-off
    MOVE sl TO em-len
    IF sl > 0
        MOVE g-src(p:sl) TO g-heap(g-htop:sl)
        ADD sl TO g-htop
    END-IF.

*> copy lit(1:litn) into the heap
LIT-TEXT.
    MOVE g-htop TO em-off
    MOVE litn TO em-len
    IF litn > 0
        MOVE lit(1:litn) TO g-heap(g-htop:litn)
        ADD litn TO g-htop
    END-IF
    *> the buffer is consumed: later literal text must not repeat it
    MOVE 0 TO litn.

EMIT-OP.
    MOVE g-htop TO em-off
    MOVE op-len TO em-len
    MOVE op-text(1:op-len) TO g-heap(g-htop:op-len)
    ADD op-len TO g-htop
    MOVE TK-OP TO em-type
    PERFORM EMIT
    IF op-len = 1 PERFORM CHECK-BRACKET END-IF.

*> Brackets must nest: an opening one is pushed; a closing one must match the
*> innermost open one. PHP reports the bad bracket where the parser stops, so
*> the first bad one (or one still open at the end) is kept as g-brerr-tok, and
*> g-brmsg says what is wrong. Lexing stops after a bad closing bracket.
CHECK-BRACKET.
    EVALUATE op-text(1:1)
        WHEN "(" WHEN "[" WHEN "{"
            IF bk-n >= 1000
                CALL "unsupported" USING "brackets nested too deeply\"
                EXIT PARAGRAPH
            END-IF
            ADD 1 TO bk-n
            MOVE op-text(1:1) TO bk-ch(bk-n)
            MOVE ln TO bk-line(bk-n)
        WHEN ")" WHEN "]" WHEN "}"
            EVALUATE TRUE
                WHEN bk-n = 0
                    PERFORM BUILD-UNMATCHED
                    PERFORM SET-BAD
                WHEN bk-ch(bk-n) = "(" AND op-text(1:1) = ")"
                    SUBTRACT 1 FROM bk-n
                WHEN bk-ch(bk-n) = "[" AND op-text(1:1) = "]"
                    SUBTRACT 1 FROM bk-n
                WHEN bk-ch(bk-n) = "{" AND op-text(1:1) = "}"
                    SUBTRACT 1 FROM bk-n
                WHEN OTHER
                    PERFORM BUILD-MISMATCH
                    PERFORM SET-BAD
            END-EVALUATE
    END-EVALUATE.

*> the closing bracket just emitted is the bad token
SET-BAD.
    MOVE g-ntok TO g-brerr-tok
    MOVE 1 TO bk-stop.

BUILD-UNMATCHED.
    MOVE SPACES TO g-brmsg
    STRING "Unmatched '" op-text(1:1) "'\" DELIMITED BY SIZE INTO g-brmsg.

BUILD-UNCLOSED.
    MOVE SPACES TO g-brmsg
    IF bk-line(bk-n) = ln
        STRING "Unclosed '" bk-ch(bk-n) "'\" DELIMITED BY SIZE INTO g-brmsg
    ELSE
        MOVE bk-line(bk-n) TO bk-num
        STRING "Unclosed '" bk-ch(bk-n) "' on line " FUNCTION TRIM(bk-num) "\"
            DELIMITED BY SIZE INTO g-brmsg
    END-IF.

BUILD-MISMATCH.
    MOVE SPACES TO g-brmsg
    IF bk-line(bk-n) = ln
        STRING "Unclosed '" bk-ch(bk-n) "' does not match '" op-text(1:1) "'\"
            DELIMITED BY SIZE INTO g-brmsg
    ELSE
        MOVE bk-line(bk-n) TO bk-num
        STRING "Unclosed '" bk-ch(bk-n) "' on line " FUNCTION TRIM(bk-num)
            " does not match '" op-text(1:1) "'\" DELIMITED BY SIZE INTO g-brmsg
    END-IF.

EMIT.
    IF g-ntok >= 299999
        CALL "rt_fatal_msg" USING "too many tokens\"
        EXIT PARAGRAPH
    END-IF
    ADD 1 TO g-ntok
    MOVE em-type TO tk-type(g-ntok)
    MOVE em-off TO tk-off(g-ntok)
    MOVE em-len TO tk-len(g-ntok)
    MOVE ln TO tk-line(g-ntok)
    MOVE ns-fq TO tk-fq(g-ntok)
    MOVE 0 TO ns-fq.
END PROGRAM lex_run.
