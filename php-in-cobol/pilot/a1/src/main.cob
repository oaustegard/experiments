>>SOURCE FORMAT IS FREE
*> PHP subset interpreter written in COBOL (GnuCOBOL 3.1).
*> Pipeline: read file -> TOKENIZE into tk-ent -> run statements with phpst.
*> phpst (statements) and phpex (expressions, precedence climbing) are
*> RECURSIVE nested programs with LOCAL-STORAGE; all interpreter state is in
*> EXTERNAL items so nested programs can see it.
IDENTIFICATION DIVISION.
PROGRAM-ID. phpcob.
ENVIRONMENT DIVISION.
INPUT-OUTPUT SECTION.
FILE-CONTROL.
    SELECT php-file ASSIGN TO ws-path
        ORGANIZATION IS LINE SEQUENTIAL
        FILE STATUS IS ws-status.
DATA DIVISION.
FILE SECTION.
FD php-file.
01 php-line PIC X(1000).
WORKING-STORAGE SECTION.
01 ws-path    PIC X(500).
01 ws-status  PIC XX.
01 ws-eof     PIC X VALUE "N".
01 ws-linelen PIC 9(6).
01 ws-inphp   PIC 9 VALUE 0.
01 ws-i       PIC 9(6).
01 ws-j       PIC 9(6).
01 ws-k       PIC 9(6).
01 ws-nx      PIC X.
01 ws-tt      PIC X.
01 ws-ts      PIC 9(6).
01 ws-te      PIC 9(6).
01 ws-tl      PIC 9(6).
01 ws-oplen   PIC 9(6).
01 two-ops-x  PIC X(59) VALUE "== != <> <= >= && || ++ -- += -= *= /= .= %= -> => << >> ::".
01 two-ops REDEFINES two-ops-x.
   05 two-op PIC XX OCCURS 20.

*> ---- global interpreter state (visible to the nested programs) ----
01 src-buf EXTERNAL PIC X(100000).
01 src-len EXTERNAL PIC 9(6).
01 tk-count EXTERNAL PIC 9(6).
01 tk-pos EXTERNAL PIC 9(6).
01 tk-area EXTERNAL.
   05 tk-ent OCCURS 10000.
      10 tk-type PIC X.
      10 tk-len  PIC 9(4).
      10 tk-text PIC X(500).
01 ws-ch EXTERNAL PIC X.
   88 is-alpha VALUE "a" THRU "z" "A" THRU "Z" "_".
   88 is-idch  VALUE "a" THRU "z" "A" THRU "Z" "0" THRU "9" "_".
   88 is-digit VALUE "0" THRU "9".
01 ev EXTERNAL.
   05 ev-t   PIC X.
   05 ev-n   PIC S9(18).
   05 ev-len PIC 9(4).
   05 ev-s   PIC X(500).
01 rv EXTERNAL.
   05 rv-t   PIC X.
   05 rv-n   PIC S9(18).
   05 rv-len PIC 9(4).
   05 rv-s   PIC X(500).
01 ws-exec EXTERNAL PIC X.
01 ws-ctl EXTERNAL PIC 9.
01 tr-res EXTERNAL PIC X.
01 fv-name EXTERNAL PIC X(64).
01 fv-idx EXTERNAL PIC 9(6).
01 cur-frame EXTERNAL PIC 9(6).
01 next-frame EXTERNAL PIC 9(6).
01 cur-argbase EXTERNAL PIC 9(6).
01 cur-argcount EXTERNAL PIC 9(6).
01 ar-sp EXTERNAL PIC 9(6).
01 ar-area EXTERNAL.
   05 ar-ent OCCURS 2000.
      10 ar-t   PIC X.
      10 ar-n   PIC S9(18).
      10 ar-len PIC 9(4).
      10 ar-s   PIC X(500).
01 vr-count EXTERNAL PIC 9(6).
01 vr-area EXTERNAL.
   05 vr-ent OCCURS 3000.
      10 vr-name  PIC X(64).
      10 vr-frame PIC 9(6).
      10 vr-t     PIC X.
      10 vr-n     PIC S9(18).
      10 vr-len   PIC 9(4).
      10 vr-s     PIC X(500).
01 fn-count EXTERNAL PIC 9(6).
01 fn-area EXTERNAL.
   05 fn-ent OCCURS 500.
      10 fn-name PIC X(64).
      10 fn-pos  PIC 9(6).

PROCEDURE DIVISION.
MAIN-PARA.
    MOVE SPACES TO src-buf
    MOVE 0 TO src-len
    MOVE 0 TO tk-count
    MOVE 1 TO tk-pos
    MOVE "1" TO ws-exec
    MOVE 0 TO ws-ctl
    MOVE 0 TO cur-frame
    MOVE 0 TO next-frame
    MOVE 0 TO ar-sp
    MOVE 0 TO vr-count
    MOVE 0 TO fn-count
    ACCEPT ws-path FROM ARGUMENT-VALUE
    OPEN INPUT php-file
    IF ws-status NOT = "00"
        DISPLAY "cannot open " FUNCTION TRIM(ws-path) UPON SYSERR
        STOP RUN RETURNING 1
    END-IF
    PERFORM UNTIL ws-eof = "Y"
        READ php-file
            AT END MOVE "Y" TO ws-eof
            NOT AT END PERFORM APPEND-LINE
        END-READ
    END-PERFORM
    CLOSE php-file
    PERFORM TOKENIZE
    PERFORM PRESCAN
    MOVE 1 TO tk-pos
    PERFORM UNTIL tk-pos > tk-count
        CALL "phpst"
    END-PERFORM
    STOP RUN.

APPEND-LINE.
    IF php-line = SPACES
        MOVE 0 TO ws-linelen
    ELSE
        MOVE FUNCTION LENGTH(FUNCTION TRIM(php-line TRAILING)) TO ws-linelen
    END-IF
    IF ws-linelen > 0
        MOVE php-line(1:ws-linelen) TO src-buf(src-len + 1:ws-linelen)
        ADD ws-linelen TO src-len
    END-IF
    ADD 1 TO src-len
    MOVE X"0A" TO src-buf(src-len:1).

*> ---------------- tokenizer ----------------
TOKENIZE.
    MOVE 1 TO ws-i
    MOVE 0 TO ws-inphp
    PERFORM UNTIL ws-i > src-len
        IF ws-inphp = 0
            PERFORM HTML-PART
        ELSE
            PERFORM PHP-PART
        END-IF
    END-PERFORM.

HTML-PART.
    MOVE ws-i TO ws-j
    PERFORM UNTIL ws-j > src-len OR FUNCTION UPPER-CASE(src-buf(ws-j:5)) = "<?PHP"
        ADD 1 TO ws-j
    END-PERFORM
    IF ws-j > ws-i
        MOVE "H" TO ws-tt
        MOVE ws-i TO ws-ts
        MOVE ws-j TO ws-te
        PERFORM ADD-TOK
    END-IF
    IF ws-j > src-len
        MOVE ws-j TO ws-i
    ELSE
        COMPUTE ws-i = ws-j + 5
        MOVE 1 TO ws-inphp
    END-IF.

PHP-PART.
    MOVE src-buf(ws-i:1) TO ws-ch
    MOVE src-buf(ws-i + 1:1) TO ws-nx
    EVALUATE TRUE
        WHEN ws-ch = SPACE OR ws-ch = X"0A" OR ws-ch = X"0D" OR ws-ch = X"09"
            ADD 1 TO ws-i
        WHEN ws-ch = "#" OR (ws-ch = "/" AND ws-nx = "/")
            PERFORM UNTIL ws-i > src-len OR src-buf(ws-i:1) = X"0A"
                ADD 1 TO ws-i
            END-PERFORM
        WHEN ws-ch = "/" AND ws-nx = "*"
            ADD 2 TO ws-i
            PERFORM UNTIL ws-i > src-len OR src-buf(ws-i:2) = "*/"
                ADD 1 TO ws-i
            END-PERFORM
            ADD 2 TO ws-i
        WHEN ws-ch = "?" AND ws-nx = ">"
            MOVE "O" TO ws-tt
            MOVE ws-i TO ws-ts
            COMPUTE ws-te = ws-i + 2
            PERFORM ADD-TOK
            MOVE ";" TO tk-text(tk-count)
            MOVE 1 TO tk-len(tk-count)
            ADD 2 TO ws-i
            MOVE 0 TO ws-inphp
            IF ws-i <= src-len AND src-buf(ws-i:1) = X"0A"
                ADD 1 TO ws-i
            END-IF
        WHEN ws-ch = "$"
            ADD 1 TO ws-i
            MOVE ws-i TO ws-ts
            PERFORM SCAN-IDENT
            MOVE "V" TO ws-tt
            PERFORM ADD-TOK
            MOVE ws-te TO ws-i
        WHEN is-alpha
            MOVE ws-i TO ws-ts
            PERFORM SCAN-IDENT
            MOVE "W" TO ws-tt
            PERFORM ADD-TOK
            MOVE ws-te TO ws-i
        WHEN is-digit
            MOVE ws-i TO ws-ts
            PERFORM SCAN-DIGITS
            MOVE "N" TO ws-tt
            PERFORM ADD-TOK
            MOVE ws-te TO ws-i
        WHEN ws-ch = '"'
            COMPUTE ws-j = ws-i + 1
            PERFORM UNTIL ws-j > src-len OR src-buf(ws-j:1) = '"'
                IF src-buf(ws-j:1) = "\"
                    ADD 2 TO ws-j
                ELSE
                    ADD 1 TO ws-j
                END-IF
            END-PERFORM
            COMPUTE ws-ts = ws-i + 1
            MOVE ws-j TO ws-te
            MOVE "D" TO ws-tt
            PERFORM ADD-TOK
            COMPUTE ws-i = ws-j + 1
        WHEN ws-ch = "'"
            ADD 1 TO tk-count
            MOVE "Q" TO tk-type(tk-count)
            MOVE SPACES TO tk-text(tk-count)
            MOVE 0 TO ws-k
            COMPUTE ws-j = ws-i + 1
            PERFORM UNTIL ws-j > src-len OR src-buf(ws-j:1) = "'"
                IF src-buf(ws-j:1) = "\" AND (src-buf(ws-j + 1:1) = "'" OR src-buf(ws-j + 1:1) = "\")
                    ADD 1 TO ws-j
                END-IF
                IF ws-k < 500
                    ADD 1 TO ws-k
                    MOVE src-buf(ws-j:1) TO tk-text(tk-count)(ws-k:1)
                END-IF
                ADD 1 TO ws-j
            END-PERFORM
            MOVE ws-k TO tk-len(tk-count)
            COMPUTE ws-i = ws-j + 1
        WHEN OTHER
            MOVE "O" TO ws-tt
            MOVE ws-i TO ws-ts
            MOVE 1 TO ws-oplen
            IF src-buf(ws-i:3) = "===" OR src-buf(ws-i:3) = "!=="
                MOVE 3 TO ws-oplen
            ELSE
                PERFORM VARYING ws-k FROM 1 BY 1 UNTIL ws-k > 20
                    IF two-op(ws-k) = src-buf(ws-i:2)
                        MOVE 2 TO ws-oplen
                    END-IF
                END-PERFORM
            END-IF
            COMPUTE ws-te = ws-i + ws-oplen
            PERFORM ADD-TOK
            ADD ws-oplen TO ws-i
    END-EVALUATE.

SCAN-IDENT.
    MOVE ws-ts TO ws-te
    PERFORM UNTIL ws-te > src-len
        MOVE src-buf(ws-te:1) TO ws-ch
        IF NOT is-idch
            EXIT PERFORM
        END-IF
        ADD 1 TO ws-te
    END-PERFORM.

SCAN-DIGITS.
    MOVE ws-ts TO ws-te
    PERFORM UNTIL ws-te > src-len
        MOVE src-buf(ws-te:1) TO ws-ch
        IF NOT is-digit
            EXIT PERFORM
        END-IF
        ADD 1 TO ws-te
    END-PERFORM.

ADD-TOK.
    ADD 1 TO tk-count
    MOVE ws-tt TO tk-type(tk-count)
    COMPUTE ws-tl = ws-te - ws-ts
    IF ws-tl > 500
        MOVE 500 TO ws-tl
    END-IF
    MOVE SPACES TO tk-text(tk-count)
    IF ws-tl > 0
        MOVE src-buf(ws-ts:ws-tl) TO tk-text(tk-count)
    END-IF
    MOVE ws-tl TO tk-len(tk-count).

*> record function names so calls can precede definitions
PRESCAN.
    PERFORM VARYING ws-k FROM 1 BY 1 UNTIL ws-k >= tk-count
        IF tk-type(ws-k) = "W" AND tk-text(ws-k) = "function"
           AND tk-type(ws-k + 1) = "W"
            ADD 1 TO fn-count
            MOVE tk-text(ws-k + 1) TO fn-name(fn-count)
            COMPUTE fn-pos(fn-count) = ws-k + 2
        END-IF
    END-PERFORM.

*> ---------------- statements ----------------
END PROGRAM phpcob.

IDENTIFICATION DIVISION.
PROGRAM-ID. phpst IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 src-len EXTERNAL PIC 9(6).
01 tk-count EXTERNAL PIC 9(6).
01 tk-pos EXTERNAL PIC 9(6).
01 tk-area EXTERNAL.
   05 tk-ent OCCURS 10000.
      10 tk-type PIC X.
      10 tk-len  PIC 9(4).
      10 tk-text PIC X(500).
01 ws-ch EXTERNAL PIC X.
01 ev EXTERNAL.
   05 ev-t   PIC X.
   05 ev-n   PIC S9(18).
   05 ev-len PIC 9(4).
   05 ev-s   PIC X(500).
01 rv EXTERNAL.
   05 rv-t   PIC X.
   05 rv-n   PIC S9(18).
   05 rv-len PIC 9(4).
   05 rv-s   PIC X(500).
01 ws-exec EXTERNAL PIC X.
01 ws-ctl EXTERNAL PIC 9.
01 tr-res EXTERNAL PIC X.
01 fv-name EXTERNAL PIC X(64).
01 fv-idx EXTERNAL PIC 9(6).
01 cur-frame EXTERNAL PIC 9(6).
01 next-frame EXTERNAL PIC 9(6).
01 cur-argbase EXTERNAL PIC 9(6).
01 cur-argcount EXTERNAL PIC 9(6).
01 ar-sp EXTERNAL PIC 9(6).
01 ar-area EXTERNAL.
   05 ar-ent OCCURS 2000.
      10 ar-t   PIC X.
      10 ar-n   PIC S9(18).
      10 ar-len PIC 9(4).
      10 ar-s   PIC X(500).
01 vr-count EXTERNAL PIC 9(6).
01 vr-area EXTERNAL.
   05 vr-ent OCCURS 3000.
      10 vr-name  PIC X(64).
      10 vr-frame PIC 9(6).
      10 vr-t     PIC X.
      10 vr-n     PIC S9(18).
      10 vr-len   PIC 9(4).
      10 vr-s     PIC X(500).
01 fn-count EXTERNAL PIC 9(6).
01 fn-area EXTERNAL.
   05 fn-ent OCCURS 500.
      10 fn-name PIC X(64).
      10 fn-pos  PIC 9(6).
LOCAL-STORAGE SECTION.
01 l-entry PIC X.
01 l-ex    PIC X.
01 l-kw    PIC X(20).
01 l-start PIC 9(6).
01 l-cpos  PIC 9(6).
01 l-spos  PIC 9(6).
01 l-bpos  PIC 9(6).
01 l-go    PIC X.
01 l-take  PIC X.
01 l-taken PIC X.
PROCEDURE DIVISION.
MAIN-ST.
    IF tk-pos > tk-count
        GOBACK
    END-IF
    MOVE ws-exec TO l-entry
    IF ws-ctl NOT = 0
        MOVE "0" TO ws-exec
    END-IF
    MOVE ws-exec TO l-ex
    MOVE tk-pos TO l-start
    EVALUATE TRUE
        WHEN tk-type(tk-pos) = "O" AND tk-text(tk-pos) = "{"
            PERFORM BLOCK-ST
        WHEN tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ";"
            ADD 1 TO tk-pos
        WHEN tk-type(tk-pos) = "H"
            IF ws-exec = "1" AND tk-len(tk-pos) > 0
                DISPLAY tk-text(tk-pos)(1:tk-len(tk-pos)) WITH NO ADVANCING
            END-IF
            ADD 1 TO tk-pos
        WHEN tk-type(tk-pos) = "W"
            MOVE tk-text(tk-pos) TO l-kw
            PERFORM WORD-ST
        WHEN OTHER
            PERFORM EXPR-ST
    END-EVALUATE
    IF tk-pos = l-start
        ADD 1 TO tk-pos
    END-IF
    MOVE l-entry TO ws-exec
    GOBACK.

BLOCK-ST.
    ADD 1 TO tk-pos
    PERFORM UNTIL tk-pos > tk-count
        OR (tk-type(tk-pos) = "O" AND tk-text(tk-pos) = "}")
        CALL "phpst"
    END-PERFORM
    ADD 1 TO tk-pos.

WORD-ST.
    EVALUATE l-kw
        WHEN "echo"
            PERFORM ECHO-ST
        WHEN "print"
            PERFORM ECHO-ST
        WHEN "if"
            PERFORM IF-ST
        WHEN "while"
            PERFORM WHILE-ST
        WHEN "for"
            PERFORM FOR-ST
        WHEN "return"
            PERFORM RET-ST
        WHEN "break"
            PERFORM BRK-ST
        WHEN "continue"
            PERFORM BRK-ST
        WHEN "function"
            PERFORM FUNC-ST
        WHEN OTHER
            PERFORM EXPR-ST
    END-EVALUATE.

SKIP-SEMI.
    IF tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ";"
        ADD 1 TO tk-pos
    END-IF.

EXPR-ST.
    CALL "phpex" USING BY CONTENT 0
    PERFORM SKIP-SEMI.

ECHO-ST.
    ADD 1 TO tk-pos
    MOVE "1" TO l-go
    PERFORM UNTIL l-go = "0"
        CALL "phpex" USING BY CONTENT 0
        IF ws-exec = "1"
            CALL "phpstr" USING BY REFERENCE ev
            IF ev-len > 0
                DISPLAY ev-s(1:ev-len) WITH NO ADVANCING
            END-IF
        END-IF
        IF tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ","
            ADD 1 TO tk-pos
        ELSE
            MOVE "0" TO l-go
        END-IF
    END-PERFORM
    PERFORM SKIP-SEMI.

RET-ST.
    ADD 1 TO tk-pos
    IF tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ";"
        MOVE "N" TO ev-t
        MOVE 0 TO ev-n
        MOVE 0 TO ev-len
    ELSE
        CALL "phpex" USING BY CONTENT 0
    END-IF
    IF l-ex = "1"
        MOVE ev TO rv
        MOVE 1 TO ws-ctl
    END-IF
    PERFORM SKIP-SEMI.

BRK-ST.
    ADD 1 TO tk-pos
    IF l-ex = "1"
        IF l-kw = "break"
            MOVE 2 TO ws-ctl
        ELSE
            MOVE 3 TO ws-ctl
        END-IF
    END-IF
    PERFORM SKIP-SEMI.

FUNC-ST.
    ADD 1 TO tk-pos
    PERFORM UNTIL tk-pos > tk-count
        OR (tk-type(tk-pos) = "O" AND tk-text(tk-pos) = "{")
        ADD 1 TO tk-pos
    END-PERFORM
    MOVE "0" TO ws-exec
    CALL "phpst"
    MOVE l-ex TO ws-exec.

IF-ST.
    ADD 1 TO tk-pos
    MOVE "0" TO l-taken
    PERFORM ONE-BRANCH
    MOVE "1" TO l-go
    PERFORM UNTIL l-go = "0"
        IF tk-type(tk-pos) = "W" AND tk-text(tk-pos) = "elseif"
            ADD 1 TO tk-pos
            PERFORM ONE-BRANCH
        ELSE
            IF tk-type(tk-pos) = "W" AND tk-text(tk-pos) = "else"
                ADD 1 TO tk-pos
                IF tk-type(tk-pos) = "W" AND tk-text(tk-pos) = "if"
                    ADD 1 TO tk-pos
                    PERFORM ONE-BRANCH
                ELSE
                    PERFORM ELSE-BODY
                    MOVE "0" TO l-go
                END-IF
            ELSE
                MOVE "0" TO l-go
            END-IF
        END-IF
    END-PERFORM.

*> one "(cond) body" pair of an if / elseif chain
ONE-BRANCH.
    IF l-taken = "1" OR l-ex NOT = "1"
        MOVE "0" TO ws-exec
    ELSE
        MOVE "1" TO ws-exec
    END-IF
    ADD 1 TO tk-pos
    CALL "phpex" USING BY CONTENT 0
    ADD 1 TO tk-pos
    MOVE "0" TO l-take
    IF ws-exec = "1"
        CALL "phptru" USING BY REFERENCE ev
        IF tr-res = "1"
            MOVE "1" TO l-take
            MOVE "1" TO l-taken
        END-IF
    END-IF
    MOVE l-take TO ws-exec
    CALL "phpst"
    MOVE l-ex TO ws-exec.

ELSE-BODY.
    IF l-taken = "1" OR l-ex NOT = "1"
        MOVE "0" TO ws-exec
    ELSE
        MOVE "1" TO ws-exec
    END-IF
    CALL "phpst"
    MOVE l-ex TO ws-exec.

LOOP-CTL.
    EVALUATE ws-ctl
        WHEN 2
            MOVE 0 TO ws-ctl
            MOVE "0" TO l-go
        WHEN 3
            MOVE 0 TO ws-ctl
        WHEN 1
            MOVE "0" TO l-go
    END-EVALUATE.

WHILE-ST.
    ADD 1 TO tk-pos
    MOVE tk-pos TO l-cpos
    MOVE "1" TO l-go
    PERFORM UNTIL l-go = "0"
        MOVE l-cpos TO tk-pos
        MOVE l-ex TO ws-exec
        ADD 1 TO tk-pos
        CALL "phpex" USING BY CONTENT 0
        ADD 1 TO tk-pos
        MOVE "0" TO l-take
        IF ws-exec = "1"
            CALL "phptru" USING BY REFERENCE ev
            IF tr-res = "1"
                MOVE "1" TO l-take
            END-IF
        END-IF
        MOVE l-take TO ws-exec
        CALL "phpst"
        MOVE l-ex TO ws-exec
        IF l-take = "1"
            PERFORM LOOP-CTL
        ELSE
            MOVE "0" TO l-go
        END-IF
    END-PERFORM.

FOR-ST.
    ADD 2 TO tk-pos
    MOVE l-ex TO ws-exec
    IF NOT (tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ";")
        CALL "phpex" USING BY CONTENT 0
    END-IF
    ADD 1 TO tk-pos
    MOVE tk-pos TO l-cpos
    MOVE "0" TO ws-exec
    IF NOT (tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ";")
        CALL "phpex" USING BY CONTENT 0
    END-IF
    ADD 1 TO tk-pos
    MOVE tk-pos TO l-spos
    IF NOT (tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ")")
        CALL "phpex" USING BY CONTENT 0
    END-IF
    ADD 1 TO tk-pos
    MOVE tk-pos TO l-bpos
    MOVE "1" TO l-go
    PERFORM UNTIL l-go = "0"
        MOVE l-cpos TO tk-pos
        MOVE l-ex TO ws-exec
        MOVE "0" TO l-take
        IF NOT (tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ";")
            CALL "phpex" USING BY CONTENT 0
            IF l-ex = "1"
                CALL "phptru" USING BY REFERENCE ev
                MOVE tr-res TO l-take
            END-IF
        ELSE
            IF l-ex = "1"
                MOVE "1" TO l-take
            END-IF
        END-IF
        ADD 1 TO tk-pos
        MOVE l-take TO ws-exec
        IF l-take = "1"
            MOVE l-bpos TO tk-pos
            CALL "phpst"
            PERFORM LOOP-CTL
            IF l-go = "1"
                MOVE l-spos TO tk-pos
                IF NOT (tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ")")
                    CALL "phpex" USING BY CONTENT 0
                END-IF
            END-IF
        ELSE
            MOVE l-bpos TO tk-pos
            MOVE "0" TO ws-exec
            CALL "phpst"
            MOVE "0" TO l-go
        END-IF
    END-PERFORM
    MOVE l-ex TO ws-exec.
END PROGRAM phpst.

*> ---------------- expressions ----------------
IDENTIFICATION DIVISION.
PROGRAM-ID. phpex IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 src-len EXTERNAL PIC 9(6).
01 tk-count EXTERNAL PIC 9(6).
01 tk-pos EXTERNAL PIC 9(6).
01 tk-area EXTERNAL.
   05 tk-ent OCCURS 10000.
      10 tk-type PIC X.
      10 tk-len  PIC 9(4).
      10 tk-text PIC X(500).
01 ws-ch EXTERNAL PIC X.
   88 is-alpha VALUE "a" THRU "z" "A" THRU "Z" "_".
   88 is-idch  VALUE "a" THRU "z" "A" THRU "Z" "0" THRU "9" "_".
01 ev EXTERNAL.
   05 ev-t   PIC X.
   05 ev-n   PIC S9(18).
   05 ev-len PIC 9(4).
   05 ev-s   PIC X(500).
01 rv EXTERNAL.
   05 rv-t   PIC X.
   05 rv-n   PIC S9(18).
   05 rv-len PIC 9(4).
   05 rv-s   PIC X(500).
01 ws-exec EXTERNAL PIC X.
01 ws-ctl EXTERNAL PIC 9.
01 tr-res EXTERNAL PIC X.
01 fv-name EXTERNAL PIC X(64).
01 fv-idx EXTERNAL PIC 9(6).
01 cur-frame EXTERNAL PIC 9(6).
01 next-frame EXTERNAL PIC 9(6).
01 cur-argbase EXTERNAL PIC 9(6).
01 cur-argcount EXTERNAL PIC 9(6).
01 ar-sp EXTERNAL PIC 9(6).
01 ar-area EXTERNAL.
   05 ar-ent OCCURS 2000.
      10 ar-t   PIC X.
      10 ar-n   PIC S9(18).
      10 ar-len PIC 9(4).
      10 ar-s   PIC X(500).
01 vr-count EXTERNAL PIC 9(6).
01 vr-area EXTERNAL.
   05 vr-ent OCCURS 3000.
      10 vr-name  PIC X(64).
      10 vr-frame PIC 9(6).
      10 vr-t     PIC X.
      10 vr-n     PIC S9(18).
      10 vr-len   PIC 9(4).
      10 vr-s     PIC X(500).
01 fn-count EXTERNAL PIC 9(6).
01 fn-area EXTERNAL.
   05 fn-ent OCCURS 500.
      10 fn-name PIC X(64).
      10 fn-pos  PIC 9(6).
LOCAL-STORAGE SECTION.
01 l-lhs.
   05 l-lhs-t   PIC X.
   05 l-lhs-n   PIC S9(18).
   05 l-lhs-len PIC 9(4).
   05 l-lhs-s   PIC X(500).
01 l-rhs.
   05 l-rhs-t   PIC X.
   05 l-rhs-n   PIC S9(18).
   05 l-rhs-len PIC 9(4).
   05 l-rhs-s   PIC X(500).
01 l-prec   PIC 99.
01 l-p1     PIC 99.
01 l-op     PIC X(3).
01 l-more   PIC X.
01 l-vi     PIC 9(6).
01 l-k      PIC 9(6).
01 l-j      PIC 9(6).
01 l-out    PIC X(500).
01 l-outlen PIC 9(4).
01 l-ch     PIC X.
01 l-ch2    PIC X.
01 l-nl     PIC 9(4).
01 l-incr   PIC S9.
01 l-c1     PIC X.
01 l-tl     PIC X.
01 l-tr2    PIC X.
01 l-cmp    PIC S9.
01 l-q      PIC S9(18).
01 l-cnt    PIC 9(6).
01 l-base   PIC 9(6).
01 l-pos    PIC 9(6).
01 l-fr     PIC 9(6).
01 l-ab     PIC 9(6).
01 l-ac     PIC 9(6).
01 l-fi     PIC 9(6).
01 l-fname  PIC X(64).
LINKAGE SECTION.
01 lk-minprec PIC 99.
PROCEDURE DIVISION USING lk-minprec.
MAIN-EX.
    PERFORM PRIMARY
    MOVE ev TO l-lhs
    MOVE "0" TO l-more
    PERFORM BIN-LOOP UNTIL l-more = "1"
    MOVE l-lhs TO ev
    GOBACK.

BIN-LOOP.
    MOVE 0 TO l-prec
    IF tk-type(tk-pos) = "O"
        PERFORM GET-PREC
    END-IF
    IF l-prec = 0 OR l-prec < lk-minprec
        MOVE "1" TO l-more
    ELSE
        MOVE tk-text(tk-pos)(1:3) TO l-op
        ADD 1 TO tk-pos
        COMPUTE l-p1 = l-prec + 1
        CALL "phpex" USING BY CONTENT l-p1
        MOVE ev TO l-rhs
        PERFORM DOBIN
        MOVE ev TO l-lhs
    END-IF.

GET-PREC.
    EVALUATE TRUE
        WHEN tk-text(tk-pos) = "||"
            MOVE 1 TO l-prec
        WHEN tk-text(tk-pos) = "&&"
            MOVE 2 TO l-prec
        WHEN tk-text(tk-pos) = "==" OR tk-text(tk-pos) = "!=" OR tk-text(tk-pos) = "==="
             OR tk-text(tk-pos) = "!==" OR tk-text(tk-pos) = "<>"
            MOVE 3 TO l-prec
        WHEN tk-text(tk-pos) = "<" OR tk-text(tk-pos) = "<=" OR tk-text(tk-pos) = ">"
             OR tk-text(tk-pos) = ">="
            MOVE 4 TO l-prec
        WHEN tk-text(tk-pos) = "."
            MOVE 5 TO l-prec
        WHEN tk-text(tk-pos) = "+" OR tk-text(tk-pos) = "-"
            MOVE 6 TO l-prec
        WHEN tk-text(tk-pos) = "*" OR tk-text(tk-pos) = "/" OR tk-text(tk-pos) = "%"
            MOVE 7 TO l-prec
    END-EVALUATE.

*> binary operator: l-lhs op l-rhs -> ev
DOBIN.
    MOVE l-lhs-t TO l-tl
    MOVE l-rhs-t TO l-tr2
    MOVE "N" TO ev-t
    MOVE 0 TO ev-n
    MOVE 0 TO ev-len
    MOVE SPACES TO ev-s
    EVALUATE TRUE
        WHEN l-op = "&&" OR l-op = "||"
            CALL "phptru" USING BY REFERENCE l-lhs
            MOVE tr-res TO l-c1
            CALL "phptru" USING BY REFERENCE l-rhs
            MOVE "B" TO ev-t
            IF l-op = "&&"
                IF l-c1 = "1" AND tr-res = "1"
                    MOVE 1 TO ev-n
                END-IF
            ELSE
                IF l-c1 = "1" OR tr-res = "1"
                    MOVE 1 TO ev-n
                END-IF
            END-IF
        WHEN l-op = "."
            CALL "phpstr" USING BY REFERENCE l-lhs
            CALL "phpstr" USING BY REFERENCE l-rhs
            MOVE "S" TO ev-t
            MOVE l-lhs-len TO ev-len
            IF l-lhs-len > 0
                MOVE l-lhs-s(1:l-lhs-len) TO ev-s(1:l-lhs-len)
            END-IF
            IF l-rhs-len > 0 AND l-lhs-len + l-rhs-len <= 500
                MOVE l-rhs-s(1:l-rhs-len) TO ev-s(l-lhs-len + 1:l-rhs-len)
                ADD l-rhs-len TO ev-len
            END-IF
        WHEN l-op = "+" OR l-op = "-" OR l-op = "*" OR l-op = "/" OR l-op = "%"
            CALL "phpnum" USING BY REFERENCE l-lhs
            CALL "phpnum" USING BY REFERENCE l-rhs
            MOVE "I" TO ev-t
            EVALUATE l-op(1:1)
                WHEN "+"
                    COMPUTE ev-n = l-lhs-n + l-rhs-n
                WHEN "-"
                    COMPUTE ev-n = l-lhs-n - l-rhs-n
                WHEN "*"
                    COMPUTE ev-n = l-lhs-n * l-rhs-n
                WHEN "/"
                    IF l-rhs-n NOT = 0
                        DIVIDE l-lhs-n BY l-rhs-n GIVING ev-n
                    END-IF
                WHEN OTHER
                    IF l-rhs-n NOT = 0
                        DIVIDE l-lhs-n BY l-rhs-n GIVING l-q
                        COMPUTE ev-n = l-lhs-n - l-q * l-rhs-n
                    END-IF
            END-EVALUATE
        WHEN l-op = "==" OR l-op = "!=" OR l-op = "<>" OR l-op = "===" OR l-op = "!=="
             OR l-op = "<" OR l-op = "<=" OR l-op = ">" OR l-op = ">="
            PERFORM COMPARE
            MOVE "B" TO ev-t
            PERFORM CMP-RESULT
    END-EVALUATE.

COMPARE.
    IF l-lhs-t = "S" AND l-rhs-t = "S"
        EVALUATE TRUE
            WHEN l-lhs-s = l-rhs-s
                MOVE 0 TO l-cmp
            WHEN l-lhs-s < l-rhs-s
                MOVE -1 TO l-cmp
            WHEN OTHER
                MOVE 1 TO l-cmp
        END-EVALUATE
    ELSE
        CALL "phpnum" USING BY REFERENCE l-lhs
        CALL "phpnum" USING BY REFERENCE l-rhs
        EVALUATE TRUE
            WHEN l-lhs-n = l-rhs-n
                MOVE 0 TO l-cmp
            WHEN l-lhs-n < l-rhs-n
                MOVE -1 TO l-cmp
            WHEN OTHER
                MOVE 1 TO l-cmp
        END-EVALUATE
    END-IF.

CMP-RESULT.
    MOVE 0 TO ev-n
    EVALUATE TRUE
        WHEN l-op = "=="
            IF l-cmp = 0
                MOVE 1 TO ev-n
            END-IF
        WHEN l-op = "!=" OR l-op = "<>"
            IF l-cmp NOT = 0
                MOVE 1 TO ev-n
            END-IF
        WHEN l-op = "==="
            IF l-cmp = 0 AND l-tl = l-tr2
                MOVE 1 TO ev-n
            END-IF
        WHEN l-op = "!=="
            IF NOT (l-cmp = 0 AND l-tl = l-tr2)
                MOVE 1 TO ev-n
            END-IF
        WHEN l-op = "<"
            IF l-cmp < 0
                MOVE 1 TO ev-n
            END-IF
        WHEN l-op = "<="
            IF l-cmp <= 0
                MOVE 1 TO ev-n
            END-IF
        WHEN l-op = ">"
            IF l-cmp > 0
                MOVE 1 TO ev-n
            END-IF
        WHEN l-op = ">="
            IF l-cmp >= 0
                MOVE 1 TO ev-n
            END-IF
    END-EVALUATE.

*> primary expression: literal, variable, call, parens, unary ops
PRIMARY.
    MOVE "N" TO ev-t
    MOVE 0 TO ev-n
    MOVE 0 TO ev-len
    MOVE SPACES TO ev-s
    EVALUATE TRUE
        WHEN tk-pos > tk-count
            CONTINUE
        WHEN tk-type(tk-pos) = "N"
            MOVE "I" TO ev-t
            MOVE FUNCTION NUMVAL(tk-text(tk-pos)) TO ev-n
            ADD 1 TO tk-pos
        WHEN tk-type(tk-pos) = "Q"
            MOVE "S" TO ev-t
            MOVE tk-text(tk-pos) TO ev-s
            MOVE tk-len(tk-pos) TO ev-len
            ADD 1 TO tk-pos
        WHEN tk-type(tk-pos) = "D"
            PERFORM INTERP
            ADD 1 TO tk-pos
        WHEN tk-type(tk-pos) = "V"
            PERFORM VARPRIM
        WHEN tk-type(tk-pos) = "W"
            PERFORM WORDPRIM
        WHEN tk-type(tk-pos) = "O" AND tk-text(tk-pos) = "("
            ADD 1 TO tk-pos
            CALL "phpex" USING BY CONTENT 0
            IF tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ")"
                ADD 1 TO tk-pos
            END-IF
        WHEN tk-type(tk-pos) = "O" AND tk-text(tk-pos) = "!"
            ADD 1 TO tk-pos
            CALL "phpex" USING BY CONTENT 8
            CALL "phptru" USING BY REFERENCE ev
            MOVE "B" TO ev-t
            IF tr-res = "1"
                MOVE 0 TO ev-n
            ELSE
                MOVE 1 TO ev-n
            END-IF
        WHEN tk-type(tk-pos) = "O" AND tk-text(tk-pos) = "-"
            ADD 1 TO tk-pos
            CALL "phpex" USING BY CONTENT 8
            CALL "phpnum" USING BY REFERENCE ev
            COMPUTE ev-n = 0 - ev-n
        WHEN tk-type(tk-pos) = "O" AND tk-text(tk-pos) = "+"
            ADD 1 TO tk-pos
            CALL "phpex" USING BY CONTENT 8
            CALL "phpnum" USING BY REFERENCE ev
        WHEN tk-type(tk-pos) = "O" AND (tk-text(tk-pos) = "++" OR tk-text(tk-pos) = "--")
            PERFORM PREINC
        WHEN OTHER
            CONTINUE
    END-EVALUATE.

PREINC.
    IF tk-text(tk-pos) = "++"
        MOVE 1 TO l-incr
    ELSE
        MOVE -1 TO l-incr
    END-IF
    ADD 1 TO tk-pos
    IF tk-type(tk-pos) = "V"
        MOVE tk-text(tk-pos) TO fv-name
        ADD 1 TO tk-pos
        CALL "phpvar"
        MOVE fv-idx TO l-vi
        PERFORM LOAD-VAR
        CALL "phpnum" USING BY REFERENCE ev
        ADD l-incr TO ev-n
        PERFORM STORE-VAR
    END-IF.

*> variable, possibly followed by assignment / compound op / ++ / --
VARPRIM.
    MOVE tk-text(tk-pos) TO fv-name
    ADD 1 TO tk-pos
    CALL "phpvar"
    MOVE fv-idx TO l-vi
    PERFORM LOAD-VAR
    IF tk-type(tk-pos) = "O"
        EVALUATE TRUE
            WHEN tk-text(tk-pos) = "="
                ADD 1 TO tk-pos
                CALL "phpex" USING BY CONTENT 0
                PERFORM STORE-VAR
            WHEN tk-text(tk-pos) = "++" OR tk-text(tk-pos) = "--"
                IF tk-text(tk-pos) = "++"
                    MOVE 1 TO l-incr
                ELSE
                    MOVE -1 TO l-incr
                END-IF
                ADD 1 TO tk-pos
                CALL "phpnum" USING BY REFERENCE ev
                MOVE ev TO l-lhs
                COMPUTE ev-n = l-lhs-n + l-incr
                PERFORM STORE-VAR
                MOVE l-lhs TO ev
            WHEN tk-text(tk-pos) = "+=" OR tk-text(tk-pos) = "-=" OR tk-text(tk-pos) = "*="
                 OR tk-text(tk-pos) = "/=" OR tk-text(tk-pos) = ".=" OR tk-text(tk-pos) = "%="
                MOVE tk-text(tk-pos)(1:1) TO l-op
                ADD 1 TO tk-pos
                MOVE ev TO l-lhs
                CALL "phpex" USING BY CONTENT 0
                MOVE ev TO l-rhs
                PERFORM DOBIN
                PERFORM STORE-VAR
            WHEN OTHER
                CONTINUE
        END-EVALUATE
    END-IF.

WORDPRIM.
    IF tk-pos + 1 <= tk-count AND tk-type(tk-pos + 1) = "O"
       AND tk-text(tk-pos + 1) = "("
        PERFORM CALLFN
    ELSE
        EVALUATE TRUE
            WHEN tk-text(tk-pos) = "true"
                MOVE "B" TO ev-t
                MOVE 1 TO ev-n
                ADD 1 TO tk-pos
            WHEN tk-text(tk-pos) = "false"
                MOVE "B" TO ev-t
                MOVE 0 TO ev-n
                ADD 1 TO tk-pos
            WHEN tk-text(tk-pos) = "PHP_EOL"
                MOVE "S" TO ev-t
                MOVE X"0A" TO ev-s(1:1)
                MOVE 1 TO ev-len
                ADD 1 TO tk-pos
            WHEN OTHER
                ADD 1 TO tk-pos
        END-EVALUATE
    END-IF.

*> "...": interpolate $name and handle backslash escapes
INTERP.
    MOVE SPACES TO l-out
    MOVE 0 TO l-outlen
    MOVE 1 TO l-k
    PERFORM UNTIL l-k > tk-len(tk-pos)
        MOVE tk-text(tk-pos)(l-k:1) TO l-ch
        EVALUATE TRUE
            WHEN l-ch = "\" AND l-k < tk-len(tk-pos)
                ADD 1 TO l-k
                MOVE tk-text(tk-pos)(l-k:1) TO l-ch2
                EVALUATE l-ch2
                    WHEN "n"
                        MOVE X"0A" TO l-ch
                    WHEN "t"
                        MOVE X"09" TO l-ch
                    WHEN "r"
                        MOVE X"0D" TO l-ch
                    WHEN OTHER
                        MOVE l-ch2 TO l-ch
                END-EVALUATE
                PERFORM APPEND-CH
                ADD 1 TO l-k
            WHEN l-ch = "$" AND l-k < tk-len(tk-pos)
                MOVE tk-text(tk-pos)(l-k + 1:1) TO ws-ch
                IF is-alpha
                    ADD 1 TO l-k
                    MOVE SPACES TO fv-name
                    MOVE 0 TO l-nl
                    PERFORM UNTIL l-k > tk-len(tk-pos)
                        MOVE tk-text(tk-pos)(l-k:1) TO ws-ch
                        IF NOT is-idch
                            EXIT PERFORM
                        END-IF
                        ADD 1 TO l-nl
                        MOVE ws-ch TO fv-name(l-nl:1)
                        ADD 1 TO l-k
                    END-PERFORM
                    CALL "phpvar"
                    MOVE fv-idx TO l-vi
                    PERFORM LOAD-VAR
                    CALL "phpstr" USING BY REFERENCE ev
                    PERFORM VARYING l-j FROM 1 BY 1 UNTIL l-j > ev-len
                        MOVE ev-s(l-j:1) TO l-ch
                        PERFORM APPEND-CH
                    END-PERFORM
                ELSE
                    MOVE "$" TO l-ch
                    PERFORM APPEND-CH
                    ADD 1 TO l-k
                END-IF
            WHEN OTHER
                PERFORM APPEND-CH
                ADD 1 TO l-k
        END-EVALUATE
    END-PERFORM
    MOVE "S" TO ev-t
    MOVE l-out TO ev-s
    MOVE l-outlen TO ev-len.

APPEND-CH.
    IF l-outlen < 500
        ADD 1 TO l-outlen
        MOVE l-ch TO l-out(l-outlen:1)
    END-IF.

LOAD-VAR.
    MOVE vr-t(l-vi) TO ev-t
    MOVE vr-n(l-vi) TO ev-n
    MOVE vr-len(l-vi) TO ev-len
    MOVE vr-s(l-vi) TO ev-s.

STORE-VAR.
    IF ws-exec = "1"
        MOVE ev-t TO vr-t(l-vi)
        MOVE ev-n TO vr-n(l-vi)
        MOVE ev-len TO vr-len(l-vi)
        MOVE ev-s TO vr-s(l-vi)
    END-IF.

*> function call: name ( args )
CALLFN.
    MOVE tk-text(tk-pos) TO l-fname
    ADD 2 TO tk-pos
    MOVE ar-sp TO l-base
    MOVE 0 TO l-cnt
    IF NOT (tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ")")
        MOVE "1" TO l-more
        PERFORM UNTIL l-more = "0" OR tk-pos > tk-count
            CALL "phpex" USING BY CONTENT 0
            ADD 1 TO ar-sp
            MOVE ev TO ar-ent(ar-sp)
            ADD 1 TO l-cnt
            IF tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ","
                ADD 1 TO tk-pos
            ELSE
                MOVE "0" TO l-more
            END-IF
        END-PERFORM
    END-IF
    ADD 1 TO tk-pos
    MOVE tk-pos TO l-pos
    MOVE cur-frame TO l-fr
    MOVE cur-argbase TO l-ab
    MOVE cur-argcount TO l-ac
    IF l-fname = "func_num_args"
        MOVE "I" TO ev-t
        MOVE l-ac TO ev-n
    ELSE
        PERFORM FIND-FN
        IF l-fi = 0
            MOVE "N" TO ev-t
            MOVE 0 TO ev-n
        ELSE
            PERFORM RUN-FN
        END-IF
    END-IF
    MOVE l-fr TO cur-frame
    MOVE l-ab TO cur-argbase
    MOVE l-ac TO cur-argcount
    MOVE l-base TO ar-sp
    MOVE l-pos TO tk-pos.

FIND-FN.
    MOVE 0 TO l-fi
    MOVE 1 TO l-k
    PERFORM UNTIL l-k > fn-count OR l-fi > 0
        IF fn-name(l-k) = l-fname
            MOVE l-k TO l-fi
        END-IF
        ADD 1 TO l-k
    END-PERFORM.

RUN-FN.
    ADD 1 TO next-frame
    MOVE next-frame TO cur-frame
    MOVE l-base TO cur-argbase
    MOVE l-cnt TO cur-argcount
    MOVE fn-pos(l-fi) TO tk-pos
    ADD 1 TO tk-pos
    MOVE 0 TO l-k
    MOVE "1" TO l-more
    PERFORM UNTIL l-more = "0" OR tk-pos > tk-count
        IF tk-type(tk-pos) = "O" AND tk-text(tk-pos) = ")"
            MOVE "0" TO l-more
        ELSE
            IF tk-type(tk-pos) = "V"
                ADD 1 TO l-k
                MOVE tk-text(tk-pos) TO fv-name
                CALL "phpvar"
                MOVE fv-idx TO l-vi
                IF l-k <= l-cnt
                    MOVE ar-ent(l-base + l-k) TO ev
                ELSE
                    MOVE "N" TO ev-t
                    MOVE 0 TO ev-n
                    MOVE 0 TO ev-len
                END-IF
                PERFORM STORE-VAR
            END-IF
            ADD 1 TO tk-pos
        END-IF
    END-PERFORM
    ADD 1 TO tk-pos
    CALL "phpst"
    IF ws-ctl = 1
        MOVE rv TO ev
    ELSE
        MOVE "N" TO ev-t
        MOVE 0 TO ev-n
        MOVE 0 TO ev-len
    END-IF
    MOVE 0 TO ws-ctl.

END PROGRAM phpex.

*> ---------------- helpers ----------------
IDENTIFICATION DIVISION.
PROGRAM-ID. phpvar.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 fv-name EXTERNAL PIC X(64).
01 fv-idx EXTERNAL PIC 9(6).
01 cur-frame EXTERNAL PIC 9(6).
01 vr-count EXTERNAL PIC 9(6).
01 vr-area EXTERNAL.
   05 vr-ent OCCURS 3000.
      10 vr-name  PIC X(64).
      10 vr-frame PIC 9(6).
      10 vr-t     PIC X.
      10 vr-n     PIC S9(18).
      10 vr-len   PIC 9(4).
      10 vr-s     PIC X(500).
01 wk-k PIC 9(6).
PROCEDURE DIVISION.
MAIN-VAR.
    MOVE 0 TO fv-idx
    PERFORM VARYING wk-k FROM 1 BY 1 UNTIL wk-k > vr-count OR fv-idx > 0
        IF vr-name(wk-k) = fv-name AND vr-frame(wk-k) = cur-frame
            MOVE wk-k TO fv-idx
        END-IF
    END-PERFORM
    IF fv-idx = 0
        ADD 1 TO vr-count
        MOVE vr-count TO fv-idx
        MOVE fv-name TO vr-name(fv-idx)
        MOVE cur-frame TO vr-frame(fv-idx)
        MOVE "N" TO vr-t(fv-idx)
        MOVE 0 TO vr-n(fv-idx)
        MOVE 0 TO vr-len(fv-idx)
        MOVE SPACES TO vr-s(fv-idx)
    END-IF
    GOBACK.
END PROGRAM phpvar.

IDENTIFICATION DIVISION.
PROGRAM-ID. phpstr.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 wk-ed PIC -(18)9.
LINKAGE SECTION.
01 lk-v.
   05 lk-t   PIC X.
   05 lk-n   PIC S9(18).
   05 lk-len PIC 9(4).
   05 lk-s   PIC X(500).
PROCEDURE DIVISION USING lk-v.
MAIN-STR.
    EVALUATE TRUE
        WHEN lk-t = "I"
            MOVE lk-n TO wk-ed
            MOVE FUNCTION TRIM(wk-ed LEADING) TO lk-s
            MOVE FUNCTION LENGTH(FUNCTION TRIM(wk-ed LEADING)) TO lk-len
        WHEN lk-t = "B"
            MOVE SPACES TO lk-s
            IF lk-n NOT = 0
                MOVE "1" TO lk-s
                MOVE 1 TO lk-len
            ELSE
                MOVE 0 TO lk-len
            END-IF
        WHEN lk-t = "N"
            MOVE SPACES TO lk-s
            MOVE 0 TO lk-len
        WHEN OTHER
            CONTINUE
    END-EVALUATE
    GOBACK.
END PROGRAM phpstr.

IDENTIFICATION DIVISION.
PROGRAM-ID. phpnum.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 wk-val PIC S9(18).
01 wk-sg  PIC S9.
01 wk-k   PIC 9(6).
01 wk-d   PIC 9.
LINKAGE SECTION.
01 lk-v.
   05 lk-t   PIC X.
   05 lk-n   PIC S9(18).
   05 lk-len PIC 9(4).
   05 lk-s   PIC X(500).
PROCEDURE DIVISION USING lk-v.
MAIN-NUM.
    EVALUATE TRUE
        WHEN lk-t = "S"
            MOVE 0 TO wk-val
            MOVE 1 TO wk-sg
            MOVE 1 TO wk-k
            PERFORM UNTIL wk-k > lk-len OR lk-s(wk-k:1) NOT = SPACE
                ADD 1 TO wk-k
            END-PERFORM
            IF wk-k <= lk-len AND lk-s(wk-k:1) = "-"
                MOVE -1 TO wk-sg
                ADD 1 TO wk-k
            ELSE
                IF wk-k <= lk-len AND lk-s(wk-k:1) = "+"
                    ADD 1 TO wk-k
                END-IF
            END-IF
            PERFORM UNTIL wk-k > lk-len
                OR lk-s(wk-k:1) < "0" OR lk-s(wk-k:1) > "9"
                MOVE lk-s(wk-k:1) TO wk-d
                COMPUTE wk-val = wk-val * 10 + wk-d
                ADD 1 TO wk-k
            END-PERFORM
            COMPUTE lk-n = wk-val * wk-sg
            MOVE "I" TO lk-t
        WHEN lk-t = "N"
            MOVE 0 TO lk-n
            MOVE "I" TO lk-t
        WHEN lk-t = "B"
            MOVE "I" TO lk-t
        WHEN OTHER
            CONTINUE
    END-EVALUATE
    GOBACK.
END PROGRAM phpnum.

*> truthiness of lk-v; result in tr-res
IDENTIFICATION DIVISION.
PROGRAM-ID. phptru.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 tr-res EXTERNAL PIC X.
LINKAGE SECTION.
01 lk-v.
   05 lk-t   PIC X.
   05 lk-n   PIC S9(18).
   05 lk-len PIC 9(4).
   05 lk-s   PIC X(500).
PROCEDURE DIVISION USING lk-v.
MAIN-TRU.
    MOVE "0" TO tr-res
    EVALUATE TRUE
        WHEN lk-t = "I" OR lk-t = "B"
            IF lk-n NOT = 0
                MOVE "1" TO tr-res
            END-IF
        WHEN lk-t = "S"
            IF lk-len > 0 AND NOT (lk-len = 1 AND lk-s(1:1) = "0")
                MOVE "1" TO tr-res
            END-IF
        WHEN OTHER
            CONTINUE
    END-EVALUATE
    GOBACK.
END PROGRAM phptru.

