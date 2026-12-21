>>SOURCE FORMAT IS FREE
*> Expression evaluator: recursive precedence climbing.
*> evalx(min) parses one unary operand, then binary operators whose
*> precedence >= min. The result is left in the EXTERNAL RES-* fields.
IDENTIFICATION DIVISION.
PROGRAM-ID. evalx IS RECURSIVE.
ENVIRONMENT DIVISION.
DATA DIVISION.
WORKING-STORAGE SECTION.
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
LOCAL-STORAGE SECTION.
01 L-OP    PIC X(3).
01 L-PREC  PIC 9.
01 L-DONE  PIC X.
01 L-NEXT  PIC 9.
01 L-VI    PIC 9(4).
01 L-K     PIC 9(4).
01 L-DIG   PIC 9.
01 L-LT    PIC X.
01 L-LN    PIC S9(18).
01 L-LS    PIC X(200).
01 L-LL    PIC 9(4).
01 R-T     PIC X.
01 R-N     PIC S9(18).
01 R-S     PIC X(200).
01 R-L     PIC 9(4).
01 CV-T    PIC X.
01 CV-N    PIC S9(18).
01 CV-S    PIC X(200).
01 CV-L    PIC 9(4).
01 CV-B    PIC X.
01 L-S2    PIC X(200).
01 L-L2    PIC 9(4).
01 L-BA    PIC X.
01 L-BB    PIC X.
01 L-NA    PIC S9(18).
01 L-NB    PIC S9(18).
01 L-Q     PIC S9(18).
01 L-EQ    PIC X.
01 L-LTF   PIC X.
01 L-GTF   PIC X.
01 L-CMP   PIC X.
01 L-ED    PIC -(18)9.
LINKAGE SECTION.
01 LK-MIN  PIC 9.
PROCEDURE DIVISION USING LK-MIN.
MAIN-EVAL.
    PERFORM PRIMARY
    MOVE "N" TO L-DONE
    PERFORM UNTIL L-DONE = "Y"
        PERFORM OP-PREC
        IF L-PREC = 0 OR L-PREC < LK-MIN
            MOVE "Y" TO L-DONE
        ELSE
            MOVE TK-TEXT(TK-POS) TO L-OP
            ADD 1 TO TK-POS
            PERFORM RES-TO-L
            COMPUTE L-NEXT = L-PREC + 1
            CALL "evalx" USING BY CONTENT L-NEXT
            PERFORM BINOP
        END-IF
    END-PERFORM
    GOBACK.

OP-PREC.
    MOVE 0 TO L-PREC
    IF TK-KIND(TK-POS) = "O"
        EVALUATE TK-TEXT(TK-POS)
          WHEN "||"  MOVE 1 TO L-PREC
          WHEN "&&"  MOVE 2 TO L-PREC
          WHEN "=="  WHEN "!=" WHEN "===" WHEN "!=="
          WHEN "<"   WHEN ">"  WHEN "<=" WHEN ">="
                     MOVE 3 TO L-PREC
          WHEN "."   MOVE 4 TO L-PREC
          WHEN "+"   WHEN "-" MOVE 5 TO L-PREC
          WHEN "*"   WHEN "/" WHEN "%" MOVE 6 TO L-PREC
          WHEN OTHER CONTINUE
        END-EVALUATE
    END-IF.

PRIMARY.
    MOVE "N" TO RES-TYPE
    MOVE 0 TO RES-NUM
    MOVE 0 TO RES-SLEN
    MOVE SPACES TO RES-STR
    EVALUATE TK-KIND(TK-POS)
      WHEN "N"
          MOVE 0 TO RES-NUM
          PERFORM VARYING L-K FROM 1 BY 1 UNTIL L-K > TK-LEN(TK-POS)
              MOVE TK-TEXT(TK-POS)(L-K:1) TO L-DIG
              COMPUTE RES-NUM = RES-NUM * 10 + L-DIG
          END-PERFORM
          ADD 1 TO TK-POS
      WHEN "S"
          MOVE "S" TO RES-TYPE
          MOVE TK-TEXT(TK-POS) TO RES-STR
          MOVE TK-LEN(TK-POS) TO RES-SLEN
          ADD 1 TO TK-POS
      WHEN "V"
          PERFORM VAR-FIND
          ADD 1 TO TK-POS
          PERFORM VAR-OP
      WHEN "I"
          PERFORM KEYWORD-VALUE
      WHEN "O"
          PERFORM PREFIX-OP
      WHEN OTHER
          ADD 1 TO TK-POS
    END-EVALUATE.

KEYWORD-VALUE.
    MOVE "B" TO RES-TYPE
    MOVE 0 TO RES-NUM
    EVALUATE TK-TEXT(TK-POS)
      WHEN "true"  WHEN "True"  WHEN "TRUE"
          MOVE 1 TO RES-NUM
      WHEN "false" WHEN "False" WHEN "FALSE"
      WHEN "null"  WHEN "Null"  WHEN "NULL"
          CONTINUE
      WHEN OTHER   MOVE "N" TO RES-TYPE
    END-EVALUATE
    ADD 1 TO TK-POS.

PREFIX-OP.
    EVALUATE TK-TEXT(TK-POS)
      WHEN "("
          ADD 1 TO TK-POS
          MOVE 1 TO L-NEXT
          CALL "evalx" USING BY CONTENT L-NEXT
          ADD 1 TO TK-POS
      WHEN "!"
          ADD 1 TO TK-POS
          MOVE 7 TO L-NEXT
          CALL "evalx" USING BY CONTENT L-NEXT
          PERFORM RES-TO-CV
          PERFORM CONV-BOOL
          IF CV-B = "Y"
              MOVE 0 TO RES-NUM
          ELSE
              MOVE 1 TO RES-NUM
          END-IF
          MOVE "B" TO RES-TYPE
      WHEN "-"
          ADD 1 TO TK-POS
          MOVE 7 TO L-NEXT
          CALL "evalx" USING BY CONTENT L-NEXT
          PERFORM RES-TO-CV
          PERFORM CONV-NUM
          COMPUTE RES-NUM = 0 - CV-N
          MOVE "N" TO RES-TYPE
      WHEN "++"
      WHEN "--"
          MOVE TK-TEXT(TK-POS)(1:1) TO L-OP
          ADD 1 TO TK-POS
          PERFORM VAR-FIND
          ADD 1 TO TK-POS
          IF L-OP = "+"
              ADD 1 TO VAR-NUM(L-VI)
          ELSE
              SUBTRACT 1 FROM VAR-NUM(L-VI)
          END-IF
          MOVE "N" TO VAR-TYPE(L-VI)
          PERFORM VAR-TO-RES
      WHEN OTHER
          ADD 1 TO TK-POS
    END-EVALUATE.

VAR-FIND.
    MOVE 0 TO L-VI
    MOVE 1 TO L-K
    PERFORM UNTIL L-K > VAR-COUNT
        IF L-VI = 0
            IF VAR-NAME(L-K) = TK-TEXT(TK-POS)(1:64)
                MOVE L-K TO L-VI
            END-IF
        END-IF
        ADD 1 TO L-K
    END-PERFORM
    IF L-VI = 0
        ADD 1 TO VAR-COUNT
        MOVE VAR-COUNT TO L-VI
        MOVE TK-TEXT(TK-POS)(1:64) TO VAR-NAME(L-VI)
        MOVE "B" TO VAR-TYPE(L-VI)
        MOVE 0 TO VAR-NUM(L-VI)
        MOVE SPACES TO VAR-STR(L-VI)
        MOVE 0 TO VAR-SLEN(L-VI)
    END-IF.

VAR-OP.
    IF TK-KIND(TK-POS) = "O"
        EVALUATE TK-TEXT(TK-POS)
          WHEN "="
              ADD 1 TO TK-POS
              MOVE 1 TO L-NEXT
              CALL "evalx" USING BY CONTENT L-NEXT
              PERFORM RES-TO-VAR
          WHEN "+="  WHEN "-="  WHEN ".="  WHEN "*="  WHEN "/="  WHEN "%="
              MOVE TK-TEXT(TK-POS)(1:1) TO L-OP
              ADD 1 TO TK-POS
              PERFORM VAR-TO-RES
              PERFORM RES-TO-L
              MOVE 1 TO L-NEXT
              CALL "evalx" USING BY CONTENT L-NEXT
              PERFORM BINOP
              PERFORM RES-TO-VAR
          WHEN "++"
              ADD 1 TO TK-POS
              PERFORM VAR-TO-RES
              ADD 1 TO VAR-NUM(L-VI)
              MOVE "N" TO VAR-TYPE(L-VI)
          WHEN "--"
              ADD 1 TO TK-POS
              PERFORM VAR-TO-RES
              SUBTRACT 1 FROM VAR-NUM(L-VI)
              MOVE "N" TO VAR-TYPE(L-VI)
          WHEN OTHER
              PERFORM VAR-TO-RES
        END-EVALUATE
    ELSE
        PERFORM VAR-TO-RES
    END-IF.

VAR-TO-RES.
    MOVE VAR-TYPE(L-VI) TO RES-TYPE
    MOVE VAR-NUM(L-VI) TO RES-NUM
    MOVE VAR-STR(L-VI) TO RES-STR
    MOVE VAR-SLEN(L-VI) TO RES-SLEN.

RES-TO-VAR.
    MOVE RES-TYPE TO VAR-TYPE(L-VI)
    MOVE RES-NUM TO VAR-NUM(L-VI)
    MOVE RES-STR TO VAR-STR(L-VI)
    MOVE RES-SLEN TO VAR-SLEN(L-VI).

RES-TO-L.
    MOVE RES-TYPE TO L-LT
    MOVE RES-NUM TO L-LN
    MOVE RES-STR TO L-LS
    MOVE RES-SLEN TO L-LL.

RES-TO-CV.
    MOVE RES-TYPE TO CV-T
    MOVE RES-NUM TO CV-N
    MOVE RES-STR TO CV-S
    MOVE RES-SLEN TO CV-L.

L-TO-CV.
    MOVE L-LT TO CV-T
    MOVE L-LN TO CV-N
    MOVE L-LS TO CV-S
    MOVE L-LL TO CV-L.

R-TO-CV.
    MOVE R-T TO CV-T
    MOVE R-N TO CV-N
    MOVE R-S TO CV-S
    MOVE R-L TO CV-L.

*> Conversions work on CV-*: CONV-NUM sets CV-N, CONV-STR sets CV-S/CV-L,
*> CONV-BOOL sets CV-B to "Y" or "N".
CONV-NUM.
    IF CV-T = "S"
        IF CV-L = 0
            MOVE 0 TO CV-N
        ELSE
            IF FUNCTION TEST-NUMVAL(CV-S(1:CV-L)) = 0
                COMPUTE CV-N = FUNCTION NUMVAL(CV-S(1:CV-L))
            ELSE
                MOVE 0 TO CV-N
            END-IF
        END-IF
    END-IF.

CONV-STR.
    EVALUATE CV-T
      WHEN "S" CONTINUE
      WHEN "B"
          MOVE SPACES TO CV-S
          IF CV-N = 0
              MOVE 0 TO CV-L
          ELSE
              MOVE "1" TO CV-S
              MOVE 1 TO CV-L
          END-IF
      WHEN OTHER
          MOVE CV-N TO L-ED
          MOVE 1 TO L-K
          PERFORM UNTIL L-K > 18 OR L-ED(L-K:1) NOT = SPACE
              ADD 1 TO L-K
          END-PERFORM
          MOVE SPACES TO CV-S
          MOVE L-ED(L-K:20 - L-K) TO CV-S
          COMPUTE CV-L = 20 - L-K
    END-EVALUATE.

CONV-BOOL.
    IF CV-T = "S"
        IF CV-L = 0 OR (CV-L = 1 AND CV-S(1:1) = "0")
            MOVE "N" TO CV-B
        ELSE
            MOVE "Y" TO CV-B
        END-IF
    ELSE
        IF CV-N = 0
            MOVE "N" TO CV-B
        ELSE
            MOVE "Y" TO CV-B
        END-IF
    END-IF.

*> Binary operator: left operand in L-*, right operand in RES-*.
BINOP.
    MOVE RES-TYPE TO R-T
    MOVE RES-NUM TO R-N
    MOVE RES-STR TO R-S
    MOVE RES-SLEN TO R-L
    EVALUATE L-OP
      WHEN "&&"
      WHEN "||"
          PERFORM L-TO-CV
          PERFORM CONV-BOOL
          MOVE CV-B TO L-BA
          PERFORM R-TO-CV
          PERFORM CONV-BOOL
          MOVE CV-B TO L-BB
          IF L-OP = "&&"
              IF L-BA = "Y" AND L-BB = "Y"
                  MOVE 1 TO RES-NUM
              ELSE
                  MOVE 0 TO RES-NUM
              END-IF
          ELSE
              IF L-BA = "Y" OR L-BB = "Y"
                  MOVE 1 TO RES-NUM
              ELSE
                  MOVE 0 TO RES-NUM
              END-IF
          END-IF
          MOVE "B" TO RES-TYPE
      WHEN "."
          PERFORM L-TO-CV
          PERFORM CONV-STR
          MOVE CV-S TO L-S2
          MOVE CV-L TO L-L2
          PERFORM R-TO-CV
          PERFORM CONV-STR
          MOVE SPACES TO RES-STR
          IF L-L2 > 0
              MOVE L-S2(1:L-L2) TO RES-STR(1:L-L2)
          END-IF
          IF CV-L > 0
              MOVE CV-S(1:CV-L) TO RES-STR(L-L2 + 1:CV-L)
          END-IF
          COMPUTE RES-SLEN = L-L2 + CV-L
          MOVE "S" TO RES-TYPE
      WHEN "+"
      WHEN "-"
      WHEN "*"
      WHEN "/"
      WHEN "%"
          PERFORM L-TO-CV
          PERFORM CONV-NUM
          MOVE CV-N TO L-NA
          PERFORM R-TO-CV
          PERFORM CONV-NUM
          MOVE CV-N TO L-NB
          MOVE "N" TO RES-TYPE
          EVALUATE L-OP
            WHEN "+" COMPUTE RES-NUM = L-NA + L-NB
            WHEN "-" COMPUTE RES-NUM = L-NA - L-NB
            WHEN "*" COMPUTE RES-NUM = L-NA * L-NB
            WHEN "/"
                IF L-NB = 0
                    MOVE 0 TO RES-NUM
                ELSE
                    COMPUTE RES-NUM = L-NA / L-NB
                END-IF
            WHEN "%"
                IF L-NB = 0
                    MOVE 0 TO RES-NUM
                ELSE
                    COMPUTE L-Q = L-NA / L-NB
                    COMPUTE RES-NUM = L-NA - L-Q * L-NB
                END-IF
          END-EVALUATE
      WHEN OTHER
          PERFORM COMPARE
          MOVE "B" TO RES-TYPE
          IF L-CMP = "Y"
              MOVE 1 TO RES-NUM
          ELSE
              MOVE 0 TO RES-NUM
          END-IF
    END-EVALUATE.

COMPARE.
    MOVE "N" TO L-CMP
    MOVE "N" TO L-EQ
    MOVE "N" TO L-LTF
    MOVE "N" TO L-GTF
    IF L-LT = "S" AND R-T = "S"
        IF L-LS = R-S
            MOVE "Y" TO L-EQ
        END-IF
        IF L-LS < R-S
            MOVE "Y" TO L-LTF
        END-IF
        IF L-LS > R-S
            MOVE "Y" TO L-GTF
        END-IF
    ELSE
        PERFORM L-TO-CV
        PERFORM CONV-NUM
        MOVE CV-N TO L-NA
        PERFORM R-TO-CV
        PERFORM CONV-NUM
        MOVE CV-N TO L-NB
        IF L-NA = L-NB
            MOVE "Y" TO L-EQ
        END-IF
        IF L-NA < L-NB
            MOVE "Y" TO L-LTF
        END-IF
        IF L-NA > L-NB
            MOVE "Y" TO L-GTF
        END-IF
    END-IF
    EVALUATE L-OP
      WHEN "=="
          IF L-EQ = "Y"
              MOVE "Y" TO L-CMP
          END-IF
      WHEN "==="
          IF L-EQ = "Y" AND L-LT = R-T
              MOVE "Y" TO L-CMP
          END-IF
      WHEN "!="
          IF L-EQ = "N"
              MOVE "Y" TO L-CMP
          END-IF
      WHEN "!=="
          IF L-EQ = "N" OR L-LT NOT = R-T
              MOVE "Y" TO L-CMP
          END-IF
      WHEN "<"
          IF L-LTF = "Y"
              MOVE "Y" TO L-CMP
          END-IF
      WHEN ">"
          IF L-GTF = "Y"
              MOVE "Y" TO L-CMP
          END-IF
      WHEN "<="
          IF L-LTF = "Y" OR L-EQ = "Y"
              MOVE "Y" TO L-CMP
          END-IF
      WHEN ">="
          IF L-GTF = "Y" OR L-EQ = "Y"
              MOVE "Y" TO L-CMP
          END-IF
    END-EVALUATE.
