>>SOURCE FORMAT IS FREE
*> tk_syntax tok lineno: a syntax error at token tok, worded as PHP words it:
*> "syntax error, unexpected <what the token is>". Like err_parse, it also
*> reports the run as unsupported on stderr (the test runner clusters on it).
*> Describes: end of file, variable "$x", identifier "x", integer "12",
*> floating-point number "1.5", double-quoted string "...", inline HTML "...",
*> token "x" (keywords and punctuation).
IDENTIFICATION DIVISION.
PROGRAM-ID. tk_expect.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 msg     PIC X(320).
01 ml      BINARY-LONG.
01 bp      BINARY-LONG.
01 ln-ed  PIC Z(9)9.
01 buf     PIC X(8192).
01 ap      BINARY-LONG.
01 ty      BINARY-LONG.
01 toff     BINARY-LONG.
01 tl      BINARY-LONG.
01 kw      PIC X(20).
01 is-kw   BINARY-LONG.
01 dq      PIC X VALUE '"'.
LINKAGE SECTION.
01 tok     BINARY-LONG.
01 lineno  BINARY-LONG.
01 exp     PIC X(120).
PROCEDURE DIVISION USING tok lineno exp.
    IF g-halt NOT = 0 GOBACK END-IF
    IF g-evalp = 0
        DISPLAY "UNSUPPORTED: parse error at line " lineno UPON SYSERR
    END-IF
    MOVE tk-type(tok) TO ty
    MOVE tk-off(tok) TO toff
    MOVE tk-len(tok) TO tl
    IF tl > 200 MOVE 200 TO tl END-IF
    IF tl < 0 MOVE 0 TO tl END-IF
    MOVE SPACES TO msg
    MOVE 1 TO ap
    STRING "syntax error, unexpected " DELIMITED BY SIZE
        INTO msg WITH POINTER ap
    EVALUATE ty
        WHEN TK-EOF
            STRING "end of file" DELIMITED BY SIZE INTO msg WITH POINTER ap
        WHEN TK-VAR
            STRING "variable " dq "$" DELIMITED BY SIZE INTO msg WITH POINTER ap
            PERFORM ADD-TEXT
            PERFORM ADD-QUOTE
        WHEN TK-IDENT
            MOVE SPACES TO kw
            IF tl > 0 AND tl <= 20
                MOVE FUNCTION LOWER-CASE(g-heap(toff:tl)) TO kw
            END-IF
            PERFORM CHECK-KEYWORD
            IF is-kw = 1
                STRING "token " dq DELIMITED BY SIZE INTO msg WITH POINTER ap
            ELSE
                STRING "identifier " dq DELIMITED BY SIZE INTO msg WITH POINTER ap
            END-IF
            IF kw = "die"
                *> PHP names the die token "exit"
                STRING "exit" DELIMITED BY SIZE INTO msg WITH POINTER ap
            ELSE
                PERFORM ADD-TEXT
            END-IF
            PERFORM ADD-QUOTE
        WHEN TK-INT
            STRING "integer " dq DELIMITED BY SIZE INTO msg WITH POINTER ap
            PERFORM ADD-TEXT
            PERFORM ADD-QUOTE
        WHEN TK-FLOAT
            STRING "floating-point number " dq DELIMITED BY SIZE INTO msg WITH POINTER ap
            PERFORM ADD-TEXT
            PERFORM ADD-QUOTE
        WHEN TK-STR
            STRING "double-quoted string " dq DELIMITED BY SIZE INTO msg WITH POINTER ap
            PERFORM ADD-TEXT
            PERFORM ADD-QUOTE
        WHEN TK-HTML
            STRING "inline HTML " dq DELIMITED BY SIZE INTO msg WITH POINTER ap
            PERFORM ADD-TEXT
            PERFORM ADD-QUOTE
        WHEN OTHER
            STRING "token " dq DELIMITED BY SIZE INTO msg WITH POINTER ap
            IF ty = TK-ISTART OR ty = TK-IEND
                STRING dq DELIMITED BY SIZE INTO msg WITH POINTER ap
            ELSE
                PERFORM ADD-TEXT
            END-IF
            PERFORM ADD-QUOTE
    END-EVALUATE
    IF exp(1:1) NOT = SPACE
        STRING ", expecting " DELIMITED BY SIZE INTO msg WITH POINTER ap
        STRING exp DELIMITED BY "\" INTO msg WITH POINTER ap
    END-IF
    *> the text may hold a backslash (the token "\"), which would end a
    *> message handed to rt_message: print it here with its length instead
    COMPUTE ml = ap - 1
    IF g-evalp NOT = 0
        STRING "\" DELIMITED BY SIZE INTO msg WITH POINTER ap
        CALL "err_parse_msg" USING lineno msg
        GOBACK
    END-IF
    MOVE 1 TO g-halt
    MOVE 255 TO g-exit
    MOVE lineno TO ln-ed
    MOVE SPACES TO buf
    MOVE 1 TO bp
    STRING x"0A" "Parse error: " msg(1:ml) " in " g-filepath(1:g-filelen)
           " on line " FUNCTION TRIM(ln-ed) x"0A"
        DELIMITED BY SIZE INTO buf WITH POINTER bp
    SUBTRACT 1 FROM bp
    CALL "web_error_out" USING buf bp
    GOBACK.

*> the token's text, from the string heap
ADD-TEXT.
    IF tl > 0
        STRING g-heap(toff:tl) DELIMITED BY SIZE INTO msg WITH POINTER ap
    END-IF.

ADD-QUOTE.
    STRING dq DELIMITED BY SIZE INTO msg WITH POINTER ap.

*> is kw a reserved word (PHP names these as tokens, not identifiers)?
CHECK-KEYWORD.
    CALL "tk_is_kw" USING kw is-kw.

END PROGRAM tk_expect.

*> tk_is_kw kw flag: flag is 1 if kw (lower case) is a reserved word
IDENTIFICATION DIVISION.
PROGRAM-ID. tk_is_kw.
DATA DIVISION.
LINKAGE SECTION.
01 kw PIC X(20).
01 is-kw BINARY-LONG.
PROCEDURE DIVISION USING kw is-kw.
    MOVE 1 TO is-kw
    EVALUATE kw
        WHEN "abstract" WHEN "and" WHEN "array" WHEN "as" WHEN "break"
        WHEN "callable" WHEN "case" WHEN "catch" WHEN "class" WHEN "clone"
        WHEN "const" WHEN "continue" WHEN "declare" WHEN "default" WHEN "die"
        WHEN "do" WHEN "echo" WHEN "else" WHEN "elseif" WHEN "empty"
        WHEN "enddeclare" WHEN "endfor" WHEN "endforeach" WHEN "endif"
        WHEN "endswitch" WHEN "endwhile" WHEN "enum" WHEN "eval" WHEN "exit"
        WHEN "extends" WHEN "final" WHEN "finally" WHEN "fn" WHEN "for"
        WHEN "foreach" WHEN "function" WHEN "global" WHEN "goto" WHEN "if"
        WHEN "implements" WHEN "include" WHEN "include_once" WHEN "instanceof"
        WHEN "insteadof" WHEN "interface" WHEN "isset" WHEN "list" WHEN "match"
        WHEN "namespace" WHEN "new" WHEN "or" WHEN "print" WHEN "private"
        WHEN "protected" WHEN "public" WHEN "readonly" WHEN "require"
        WHEN "require_once" WHEN "return" WHEN "static" WHEN "switch"
        WHEN "throw" WHEN "trait" WHEN "try" WHEN "unset" WHEN "use" WHEN "var"
        WHEN "while" WHEN "xor" WHEN "yield"
            CONTINUE
        WHEN OTHER
            MOVE 0 TO is-kw
    END-EVALUATE.
    GOBACK.
END PROGRAM tk_is_kw.

*> tk_syntax tok lineno: a syntax error with no "expecting" clause
IDENTIFICATION DIVISION.
PROGRAM-ID. tk_syntax.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 no-exp PIC X(120) VALUE SPACES.
LINKAGE SECTION.
01 tok     BINARY-LONG.
01 lineno  BINARY-LONG.
PROCEDURE DIVISION USING tok lineno.
    CALL "tk_expect" USING tok lineno no-exp
    GOBACK.
END PROGRAM tk_syntax.
