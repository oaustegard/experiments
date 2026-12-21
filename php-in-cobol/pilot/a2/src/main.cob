>>SOURCE FORMAT IS FREE
*> PHP interpreter written in COBOL: entry program.
*> Usage: phpcob <file.php>
*> Tokenizes the file, then runs statements flat: blocks are no-ops, if/else
*> skips untaken branches, and while jumps back to its condition at the end
*> of its body. Expressions are evaluated by the recursive program evalx.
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
01 ws-path   PIC X(500).
01 ws-status PIC XX.
01 ws-eof    PIC X VALUE "N".
01 WS-SRC    PIC X(60000).
01 WS-PTR    PIC 9(6) VALUE 1.
01 WS-LEN    PIC 9(6).
01 WS-P      PIC 9(6).
01 WS-C      PIC X.
01 WS-ST     PIC 9(6).
01 WS-N      PIC 9(6).
01 WS-K      PIC 9(4).
01 WS-Q      PIC X.
01 WS-ESC    PIC X.
01 WS-DONE   PIC X VALUE "N".
01 WS-KIND   PIC X.
01 WS-TXT    PIC X(200).
01 WS-TLEN   PIC 9(4).
01 WS-ONE    PIC 9 VALUE 1.
01 WS-ED     PIC -(18)9.
01 WS-TRUE   PIC X.
01 WS-IFLOOP PIC X.
01 WS-DEPTH  PIC S9(4).
01 WS-W      PIC 9(5).
01 WS-B      PIC 9(5).
01 WS-RE     PIC X.
01 LOOP-STACK.
   05 LP-TOP PIC 9(3) VALUE 0.
   05 LP-ENT OCCURS 50 TIMES.
      10 LP-COND PIC 9(5).
      10 LP-END  PIC 9(5).
01 PHPSTATE EXTERNAL.
   05 TK-COUNT PIC 9(5).
   05 TK-POS   PIC 9(5).
   05 TK-ENTRY OCCURS 3000 TIMES.
      10 TK-KIND PIC X.
      10 TK-TEXT PIC X(200).
      10 TK-LEN  PIC 9(4).
   05 VAR-COUNT PIC 9(4).
   05 VAR-ENTRY OCCURS 300 TIMES.
      10 VAR-NAME PIC X(64).
      10 VAR-TYPE PIC X.
      10 VAR-NUM  PIC S9(18).
      10 VAR-STR  PIC X(200).
      10 VAR-SLEN PIC 9(4).
   05 RES-TYPE PIC X.
   05 RES-NUM  PIC S9(18).
   05 RES-STR  PIC X(200).
   05 RES-SLEN PIC 9(4).
PROCEDURE DIVISION.
MAIN-PARA.
    ACCEPT ws-path FROM ARGUMENT-VALUE
    OPEN INPUT php-file
    IF ws-status NOT = "00"
        DISPLAY "cannot open " FUNCTION TRIM(ws-path) UPON SYSERR
        STOP RUN RETURNING 1
    END-IF
    PERFORM UNTIL ws-eof = "Y"
        READ php-file
            AT END MOVE "Y" TO ws-eof
            NOT AT END
                STRING FUNCTION TRIM(php-line TRAILING) X"0A"
                    DELIMITED BY SIZE INTO WS-SRC WITH POINTER WS-PTR
        END-READ
    END-PERFORM
    CLOSE php-file
    COMPUTE WS-LEN = WS-PTR - 1
    MOVE 0 TO VAR-COUNT
    MOVE 0 TO LP-TOP
    PERFORM TOKENIZE
    MOVE 1 TO TK-POS
    PERFORM UNTIL TK-POS > TK-COUNT
        PERFORM RUN-STMT
    END-PERFORM
    STOP RUN.

*> ---------------- tokenizer ----------------
TOKENIZE.
    MOVE 1 TO WS-P
    MOVE 0 TO TK-COUNT
    MOVE "N" TO WS-DONE
    PERFORM UNTIL WS-P > WS-LEN OR WS-DONE = "Y"
        MOVE WS-SRC(WS-P:1) TO WS-C
        EVALUATE TRUE
          WHEN WS-C = SPACE OR WS-C = X"0A" OR WS-C = X"0D" OR WS-C = X"09"
              ADD 1 TO WS-P
          WHEN WS-SRC(WS-P:5) = "<?php"
              ADD 5 TO WS-P
          WHEN WS-SRC(WS-P:2) = "?>"
              MOVE ";" TO WS-TXT
              MOVE "O" TO WS-KIND
              MOVE 1 TO WS-TLEN
              PERFORM ADD-TOK
              MOVE "Y" TO WS-DONE
          WHEN WS-C = "#" OR WS-SRC(WS-P:2) = "//"
              PERFORM UNTIL WS-P > WS-LEN OR WS-SRC(WS-P:1) = X"0A"
                  ADD 1 TO WS-P
              END-PERFORM
          WHEN WS-SRC(WS-P:2) = "/*"
              ADD 2 TO WS-P
              PERFORM UNTIL WS-P > WS-LEN OR WS-SRC(WS-P:2) = "*/"
                  ADD 1 TO WS-P
              END-PERFORM
              ADD 2 TO WS-P
          WHEN WS-C = "$"
              ADD 1 TO WS-P
              PERFORM READ-IDENT
              MOVE "V" TO WS-KIND
              PERFORM ADD-TOK
          WHEN WS-C IS ALPHABETIC OR WS-C = "_"
              PERFORM READ-IDENT
              MOVE "I" TO WS-KIND
              PERFORM ADD-TOK
          WHEN WS-C IS NUMERIC
              PERFORM READ-NUM
              MOVE "N" TO WS-KIND
              PERFORM ADD-TOK
          WHEN WS-C = '"' OR WS-C = "'"
              PERFORM READ-STRING
          WHEN OTHER
              PERFORM READ-OP
        END-EVALUATE
    END-PERFORM.

ADD-TOK.
    ADD 1 TO TK-COUNT
    MOVE WS-KIND TO TK-KIND(TK-COUNT)
    MOVE WS-TXT TO TK-TEXT(TK-COUNT)
    MOVE WS-TLEN TO TK-LEN(TK-COUNT).

READ-IDENT.
    MOVE WS-P TO WS-ST
    PERFORM UNTIL WS-P > WS-LEN
        MOVE WS-SRC(WS-P:1) TO WS-C
        IF (WS-C >= "a" AND WS-C <= "z") OR (WS-C >= "A" AND WS-C <= "Z")
           OR WS-C = "_" OR (WS-C >= "0" AND WS-C <= "9")
            ADD 1 TO WS-P
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    COMPUTE WS-N = WS-P - WS-ST
    IF WS-N > 200
        MOVE 200 TO WS-N
    END-IF
    MOVE SPACES TO WS-TXT
    IF WS-N > 0
        MOVE WS-SRC(WS-ST:WS-N) TO WS-TXT
    END-IF
    MOVE WS-N TO WS-TLEN.

READ-NUM.
    MOVE WS-P TO WS-ST
    PERFORM UNTIL WS-P > WS-LEN
        MOVE WS-SRC(WS-P:1) TO WS-C
        IF WS-C IS NUMERIC
            ADD 1 TO WS-P
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    COMPUTE WS-N = WS-P - WS-ST
    MOVE SPACES TO WS-TXT
    MOVE WS-SRC(WS-ST:WS-N) TO WS-TXT
    MOVE WS-N TO WS-TLEN.

READ-STRING.
    MOVE WS-C TO WS-Q
    ADD 1 TO WS-P
    MOVE SPACES TO WS-TXT
    MOVE 0 TO WS-K
    PERFORM UNTIL WS-P > WS-LEN
        MOVE WS-SRC(WS-P:1) TO WS-C
        IF WS-C = WS-Q
            EXIT PERFORM
        END-IF
        IF WS-C = "\" AND WS-P < WS-LEN
            ADD 1 TO WS-P
            MOVE WS-SRC(WS-P:1) TO WS-ESC
            EVALUATE TRUE
              WHEN WS-Q = '"' AND WS-ESC = "n"
                  MOVE X"0A" TO WS-C
              WHEN WS-Q = '"' AND WS-ESC = "t"
                  MOVE X"09" TO WS-C
              WHEN WS-Q = '"' AND WS-ESC = "$"
                  MOVE "$" TO WS-C
              WHEN WS-ESC = "\" OR WS-ESC = WS-Q
                  MOVE WS-ESC TO WS-C
              WHEN OTHER
                  ADD 1 TO WS-K
                  IF WS-K <= 200
                      MOVE "\" TO WS-TXT(WS-K:1)
                  END-IF
                  MOVE WS-ESC TO WS-C
            END-EVALUATE
        END-IF
        ADD 1 TO WS-K
        IF WS-K <= 200
            MOVE WS-C TO WS-TXT(WS-K:1)
        END-IF
        ADD 1 TO WS-P
    END-PERFORM
    ADD 1 TO WS-P
    IF WS-K > 200
        MOVE 200 TO WS-TLEN
    ELSE
        MOVE WS-K TO WS-TLEN
    END-IF
    MOVE "S" TO WS-KIND
    PERFORM ADD-TOK.

READ-OP.
    MOVE 1 TO WS-N
    EVALUATE TRUE
      WHEN WS-SRC(WS-P:3) = "===" OR WS-SRC(WS-P:3) = "!=="
          MOVE 3 TO WS-N
      WHEN WS-SRC(WS-P:2) = "==" OR WS-SRC(WS-P:2) = "!="
        OR WS-SRC(WS-P:2) = "<=" OR WS-SRC(WS-P:2) = ">="
        OR WS-SRC(WS-P:2) = "&&" OR WS-SRC(WS-P:2) = "||"
        OR WS-SRC(WS-P:2) = "++" OR WS-SRC(WS-P:2) = "--"
        OR WS-SRC(WS-P:2) = "+=" OR WS-SRC(WS-P:2) = "-="
        OR WS-SRC(WS-P:2) = ".=" OR WS-SRC(WS-P:2) = "*="
        OR WS-SRC(WS-P:2) = "/=" OR WS-SRC(WS-P:2) = "%="
          MOVE 2 TO WS-N
      WHEN OTHER
          MOVE 1 TO WS-N
    END-EVALUATE
    MOVE SPACES TO WS-TXT
    MOVE WS-SRC(WS-P:WS-N) TO WS-TXT
    MOVE "O" TO WS-KIND
    MOVE WS-N TO WS-TLEN
    ADD WS-N TO WS-P
    PERFORM ADD-TOK.

*> ---------------- statements ----------------
RUN-STMT.
    IF LP-TOP > 0
        IF TK-POS = LP-END(LP-TOP)
            MOVE LP-COND(LP-TOP) TO TK-POS
        END-IF
    END-IF
    IF TK-POS <= TK-COUNT
        IF TK-KIND(TK-POS) = "I"
            EVALUATE FUNCTION LOWER-CASE(TK-TEXT(TK-POS))
              WHEN "echo"
                  PERFORM DO-ECHO
              WHEN "if"
                  ADD 1 TO TK-POS
                  PERFORM IF-COND
              WHEN "elseif"
              WHEN "else"
                  PERFORM SKIP-CHAIN
              WHEN "while"
                  PERFORM DO-WHILE
              WHEN OTHER
                  PERFORM EXPR-STMT
            END-EVALUATE
        ELSE
            IF TK-KIND(TK-POS) = "O"
              AND (TK-TEXT(TK-POS) = "{" OR TK-TEXT(TK-POS) = "}"
                   OR TK-TEXT(TK-POS) = ";")
                ADD 1 TO TK-POS
            ELSE
                PERFORM EXPR-STMT
            END-IF
        END-IF
    END-IF.

EXPR-STMT.
    CALL "evalx" USING BY CONTENT WS-ONE
    PERFORM SKIP-TO-SEMI.

DO-ECHO.
    ADD 1 TO TK-POS
    PERFORM UNTIL TK-POS > TK-COUNT
        CALL "evalx" USING BY CONTENT WS-ONE
        PERFORM PRINT-RES
        IF TK-KIND(TK-POS) = "O" AND TK-TEXT(TK-POS) = ","
            ADD 1 TO TK-POS
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    PERFORM SKIP-TO-SEMI.

PRINT-RES.
    EVALUATE RES-TYPE
      WHEN "S"
          IF RES-SLEN > 0
              DISPLAY RES-STR(1:RES-SLEN) WITH NO ADVANCING
          END-IF
      WHEN "N"
          MOVE RES-NUM TO WS-ED
          MOVE 1 TO WS-K
          PERFORM UNTIL WS-K > 18 OR WS-ED(WS-K:1) NOT = SPACE
              ADD 1 TO WS-K
          END-PERFORM
          DISPLAY WS-ED(WS-K:20 - WS-K) WITH NO ADVANCING
      WHEN "B"
          IF RES-NUM NOT = 0
              DISPLAY "1" WITH NO ADVANCING
          END-IF
      WHEN OTHER
          CONTINUE
    END-EVALUATE.

TRUTH-RES.
    MOVE "N" TO WS-TRUE
    IF RES-TYPE = "S"
        IF RES-SLEN > 0
            IF RES-SLEN = 1 AND RES-STR(1:1) = "0"
                CONTINUE
            ELSE
                MOVE "Y" TO WS-TRUE
            END-IF
        END-IF
    ELSE
        IF RES-NUM NOT = 0
            MOVE "Y" TO WS-TRUE
        END-IF
    END-IF.

*> Called with TK-POS just past the "if" keyword (at "(").
IF-COND.
    MOVE "Y" TO WS-IFLOOP
    PERFORM UNTIL WS-IFLOOP = "N"
        CALL "evalx" USING BY CONTENT WS-ONE
        PERFORM TRUTH-RES
        IF WS-TRUE = "Y"
            MOVE "N" TO WS-IFLOOP
        ELSE
            PERFORM SKIP-STMT
            MOVE "N" TO WS-IFLOOP
            IF TK-KIND(TK-POS) = "I"
                EVALUATE FUNCTION LOWER-CASE(TK-TEXT(TK-POS))
                  WHEN "else"
                      ADD 1 TO TK-POS
                  WHEN "elseif"
                      ADD 1 TO TK-POS
                      MOVE "Y" TO WS-IFLOOP
                  WHEN OTHER
                      CONTINUE
                END-EVALUATE
            END-IF
        END-IF
    END-PERFORM.

*> After a taken branch, an else/elseif token means the rest of the chain
*> must be skipped.
SKIP-CHAIN.
    MOVE "Y" TO WS-IFLOOP
    PERFORM UNTIL WS-IFLOOP = "N" OR TK-POS > TK-COUNT
        IF TK-KIND(TK-POS) = "I"
            EVALUATE FUNCTION LOWER-CASE(TK-TEXT(TK-POS))
              WHEN "elseif"
                  ADD 1 TO TK-POS
                  PERFORM SKIP-PAREN
                  PERFORM SKIP-STMT
              WHEN "else"
                  ADD 1 TO TK-POS
                  PERFORM SKIP-STMT
                  MOVE "N" TO WS-IFLOOP
              WHEN OTHER
                  MOVE "N" TO WS-IFLOOP
            END-EVALUATE
        ELSE
            MOVE "N" TO WS-IFLOOP
        END-IF
    END-PERFORM.

*> while: TK-POS is at the "while" keyword.
DO-WHILE.
    MOVE TK-POS TO WS-W
    MOVE "N" TO WS-RE
    IF LP-TOP > 0
        IF LP-COND(LP-TOP) = WS-W
            MOVE "Y" TO WS-RE
        END-IF
    END-IF
    ADD 1 TO TK-POS
    CALL "evalx" USING BY CONTENT WS-ONE
    PERFORM TRUTH-RES
    IF WS-TRUE = "Y"
        IF WS-RE = "N"
            ADD 1 TO LP-TOP
            MOVE WS-W TO LP-COND(LP-TOP)
            MOVE TK-POS TO WS-B
            PERFORM SKIP-STMT
            MOVE TK-POS TO LP-END(LP-TOP)
            MOVE WS-B TO TK-POS
        END-IF
    ELSE
        IF WS-RE = "Y"
            SUBTRACT 1 FROM LP-TOP
        END-IF
        PERFORM SKIP-STMT
    END-IF.

SKIP-TO-SEMI.
    PERFORM UNTIL TK-POS > TK-COUNT
        IF TK-KIND(TK-POS) = "O" AND TK-TEXT(TK-POS) = ";"
            ADD 1 TO TK-POS
            EXIT PERFORM
        END-IF
        ADD 1 TO TK-POS
    END-PERFORM.

*> Skip one statement: a brace block, or tokens up to the next ";".
SKIP-STMT.
    IF TK-POS <= TK-COUNT
        IF TK-KIND(TK-POS) = "O" AND TK-TEXT(TK-POS) = "{"
            MOVE 0 TO WS-DEPTH
            PERFORM UNTIL TK-POS > TK-COUNT
                IF TK-KIND(TK-POS) = "O"
                    IF TK-TEXT(TK-POS) = "{"
                        ADD 1 TO WS-DEPTH
                    ELSE
                        IF TK-TEXT(TK-POS) = "}"
                            SUBTRACT 1 FROM WS-DEPTH
                        END-IF
                    END-IF
                END-IF
                ADD 1 TO TK-POS
                IF WS-DEPTH = 0
                    EXIT PERFORM
                END-IF
            END-PERFORM
        ELSE
            PERFORM SKIP-TO-SEMI
        END-IF
    END-IF.

*> Skip a parenthesised group starting at "(".
SKIP-PAREN.
    MOVE 0 TO WS-DEPTH
    PERFORM UNTIL TK-POS > TK-COUNT
        IF TK-KIND(TK-POS) = "O"
            IF TK-TEXT(TK-POS) = "("
                ADD 1 TO WS-DEPTH
            ELSE
                IF TK-TEXT(TK-POS) = ")"
                    SUBTRACT 1 FROM WS-DEPTH
                END-IF
            END-IF
        END-IF
        ADD 1 TO TK-POS
        IF WS-DEPTH = 0
            EXIT PERFORM
        END-IF
    END-PERFORM.
