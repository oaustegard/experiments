>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_match.
*> preg_match(pattern, subject) for a subset of PCRE: literals, '.', classes
*> [...] with ranges and negation, \d \w \s (and their negations), escaped
*> literals, ^ $, the quantifiers * + ? {n} {n,} {n,m} (greedy) and the i and u
*> flags. Groups, alternation, backreferences and lazy quantifiers are
*> unsupported. The third argument (matches) is unsupported too.
*> The matcher is pr_match, below; both share the compiled pattern in preg.cpy.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==p==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
01 one-n     BINARY-LONG VALUE 1.
01 two-n     BINARY-LONG VALUE 2.
01 four-n    BINARY-LONG VALUE 4.
01 ok        BINARY-LONG.
01 zero-f    BINARY-LONG VALUE 0.
01 pat-len   BINARY-LONG.
01 pat-e     BINARY-LONG.
01 pat-h     BINARY-LONG.
01 k         BINARY-LONG.
01 w-ch      PIC X.
01 w-ch2     PIC X.
01 w-cl      PIC X.
01 w-ord     BINARY-LONG.
01 w-o2      BINARY-LONG.
01 w-lo      BINARY-LONG.
01 w-hi      BINARY-LONG.
01 w-code    BINARY-LONG.
01 w-in      BINARY-LONG.
01 w-kind    BINARY-LONG.
01 w-neg     BINARY-LONG.
01 w-first   BINARY-LONG.
01 w-closed  BINARY-LONG.
01 w-found   BINARY-LONG.
01 w-fo      BINARY-DOUBLE SIGNED.
01 w-st      BINARY-LONG.
01 w-n1      BINARY-LONG.
01 w-n2      BINARY-LONG.
01 w-nd      BINARY-LONG.
01 w-dig     BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF      *> mode 1: report by-reference params
    CALL "bi_argc" USING BI-CALL two-n four-n ok
    IF ok = 0 GOBACK END-IF
    IF BI-ARGC >= 3
        CALL "unsupported" USING "preg_match with a matches argument\"
        GOBACK
    END-IF
    CALL "bi_str" USING BI-CALL one-n p
    CALL "bi_str" USING BI-CALL two-n s
    MOVE 0 TO PR-NATOMS
    MOVE 0 TO PR-ICASE
    MOVE s-h TO PR-SUBJ-H
    MOVE s-i TO PR-SUBJ-LEN
    MOVE p-i TO pat-len
    MOVE p-h TO pat-h
    IF pat-len < 2
        CALL "unsupported" USING "preg_match with an empty or undelimited pattern\"
        GOBACK
    END-IF
    *> the closing delimiter is the last occurrence of the matching one
    MOVE g-heap(pat-h:1) TO w-ch
    EVALUATE w-ch
        WHEN "(" MOVE ")" TO w-cl
        WHEN "[" MOVE "]" TO w-cl
        WHEN "{" MOVE "}" TO w-cl
        WHEN "<" MOVE ">" TO w-cl
        WHEN OTHER MOVE w-ch TO w-cl
    END-EVALUATE
    MOVE 0 TO w-found
    MOVE pat-len TO pat-e
    PERFORM VARYING pat-e FROM pat-len BY -1 UNTIL pat-e < 2 OR w-found = 1
        IF g-heap(pat-h + pat-e - 1:1) = w-cl
            MOVE 1 TO w-found
        END-IF
    END-PERFORM
    IF w-found = 0
        CALL "unsupported" USING "preg_match with an undelimited pattern\"
        GOBACK
    END-IF
    ADD 1 TO pat-e          *> the VARYING step ran once past the delimiter
    *> flags after the closing delimiter
    COMPUTE k = pat-e + 1
    PERFORM UNTIL k > pat-len
        MOVE g-heap(pat-h + k - 1:1) TO w-ch
        EVALUATE w-ch
            WHEN "i" MOVE 1 TO PR-ICASE
            WHEN "u" CONTINUE
            WHEN OTHER
                CALL "unsupported" USING "preg_match with this flag\"
                GOBACK
        END-EVALUATE
        ADD 1 TO k
    END-PERFORM
    *> the body: pattern positions 2 .. pat-e - 1
    MOVE 2 TO k
    PERFORM UNTIL k >= pat-e
        PERFORM PARSE-TOKEN
    END-PERFORM
    *> unanchored search: try every start position
    MOVE 0 TO w-found
    PERFORM VARYING w-st FROM 1 BY 1 UNTIL w-st > s-i + 1 OR w-found = 1
        CALL "pr_match" USING one-n w-st w-found
    END-PERFORM
    MOVE w-found TO w-fo
    CALL "bi_ret_int" USING BI-CALL w-fo
    GOBACK.

*> the pattern character at k (SPACE past the body)
GET-CH.
    IF k < pat-e
        MOVE g-heap(pat-h + k - 1:1) TO w-ch
    ELSE
        MOVE SPACE TO w-ch
    END-IF.

*> the pattern character at k+1
PEEK-CH.
    IF k + 1 < pat-e
        MOVE g-heap(pat-h + k:1) TO w-ch2
    ELSE
        MOVE SPACE TO w-ch2
    END-IF.

*> a new atom, an empty set; PR-NATOMS is its index
ADD-ATOM.
    IF PR-NATOMS >= 256
        CALL "unsupported" USING "preg_match with more than 256 atoms\"
        GOBACK
    END-IF
    ADD 1 TO PR-NATOMS
    MOVE 1 TO PR-TYPE(PR-NATOMS)
    MOVE 1 TO PR-MIN(PR-NATOMS)
    MOVE 1 TO PR-MAX(PR-NATOMS)
    MOVE ALL '0' TO PR-SET(PR-NATOMS).

*> add the character with ordinal w-ord (1..256) to the current atom
SET-ORD.
    MOVE '1' TO PR-SET(PR-NATOMS)(w-ord:1)
    IF PR-ICASE = 1
        COMPUTE w-o2 = FUNCTION ORD(FUNCTION LOWER-CASE(FUNCTION CHAR(w-ord)))
        MOVE '1' TO PR-SET(PR-NATOMS)(w-o2:1)
        COMPUTE w-o2 = FUNCTION ORD(FUNCTION UPPER-CASE(FUNCTION CHAR(w-ord)))
        MOVE '1' TO PR-SET(PR-NATOMS)(w-o2:1)
    END-IF.

*> add the ordinals w-lo .. w-hi
SET-RANGE.
    PERFORM VARYING w-ord FROM w-lo BY 1 UNTIL w-ord > w-hi
        PERFORM SET-ORD
    END-PERFORM.

*> is byte code w-ord - 1 in the class of w-kind (1 d, 2 w, 3 s)? sets w-in
CLS-TEST.
    COMPUTE w-code = w-ord - 1
    MOVE 0 TO w-in
    EVALUATE w-kind
        WHEN 1
            IF w-code >= 48 AND w-code <= 57 MOVE 1 TO w-in END-IF
        WHEN 2
            IF (w-code >= 48 AND w-code <= 57) OR (w-code >= 65 AND w-code <= 90)
               OR (w-code >= 97 AND w-code <= 122) OR w-code = 95
                MOVE 1 TO w-in
            END-IF
        WHEN 3
            IF (w-code >= 9 AND w-code <= 13) OR w-code = 32 MOVE 1 TO w-in END-IF
    END-EVALUATE.

*> add the class named by the escape letter w-ch (d D w W s S)
SET-ESC.
    EVALUATE TRUE
        WHEN w-ch = "d" MOVE 1 TO w-kind MOVE 0 TO w-neg
        WHEN w-ch = "D" MOVE 1 TO w-kind MOVE 1 TO w-neg
        WHEN w-ch = "w" MOVE 2 TO w-kind MOVE 0 TO w-neg
        WHEN w-ch = "W" MOVE 2 TO w-kind MOVE 1 TO w-neg
        WHEN w-ch = "s" MOVE 3 TO w-kind MOVE 0 TO w-neg
        WHEN OTHER      MOVE 3 TO w-kind MOVE 1 TO w-neg
    END-EVALUATE
    PERFORM VARYING w-ord FROM 1 BY 1 UNTIL w-ord > 256
        PERFORM CLS-TEST
        IF (w-neg = 0 AND w-in = 1) OR (w-neg = 1 AND w-in = 0)
            PERFORM SET-ORD
        END-IF
    END-PERFORM.

*> the ordinal for the escaped character w-ch (\n \t \r \f \v \e, else itself)
ESC-LIT-ORD.
    EVALUATE w-ch
        WHEN "n" MOVE 11 TO w-ord
        WHEN "t" MOVE 10 TO w-ord
        WHEN "r" MOVE 14 TO w-ord
        WHEN "f" MOVE 13 TO w-ord
        WHEN "v" MOVE 12 TO w-ord
        WHEN "e" MOVE 28 TO w-ord
        WHEN OTHER COMPUTE w-ord = FUNCTION ORD(w-ch)
    END-EVALUATE.

PARSE-TOKEN.
    PERFORM GET-CH
    EVALUATE TRUE
        WHEN w-ch = "^"
            PERFORM ADD-ATOM
            MOVE 2 TO PR-TYPE(PR-NATOMS)
            ADD 1 TO k
        WHEN w-ch = "$"
            PERFORM ADD-ATOM
            MOVE 3 TO PR-TYPE(PR-NATOMS)
            ADD 1 TO k
        WHEN w-ch = "."
            PERFORM ADD-ATOM
            MOVE ALL '1' TO PR-SET(PR-NATOMS)
            MOVE '0' TO PR-SET(PR-NATOMS)(11:1)
            ADD 1 TO k
        WHEN w-ch = "["
            PERFORM PARSE-CLASS
        WHEN w-ch = "\"
            PERFORM PARSE-ESC
        WHEN w-ch = "(" OR w-ch = ")" OR w-ch = "|"
            CALL "unsupported" USING "preg_match with a group or alternation\"
            GOBACK
        WHEN w-ch = "*" OR w-ch = "+" OR w-ch = "?" OR w-ch = "{"
            PERFORM PARSE-QUANT
        WHEN OTHER
            PERFORM ADD-ATOM
            COMPUTE w-ord = FUNCTION ORD(w-ch)
            PERFORM SET-ORD
            ADD 1 TO k
    END-EVALUATE.

*> \ at k: a class escape, or a literal
PARSE-ESC.
    ADD 1 TO k
    IF k >= pat-e
        CALL "unsupported" USING "preg_match with a trailing backslash\"
        GOBACK
    END-IF
    PERFORM GET-CH
    EVALUATE TRUE
        WHEN w-ch = "d" OR w-ch = "D" OR w-ch = "w" OR w-ch = "W"
             OR w-ch = "s" OR w-ch = "S"
            PERFORM ADD-ATOM
            PERFORM SET-ESC
        WHEN (w-ch >= "0" AND w-ch <= "9") OR w-ch = "b" OR w-ch = "B"
             OR w-ch = "A" OR w-ch = "z" OR w-ch = "Z"
            CALL "unsupported" USING "preg_match with this escape\"
            GOBACK
        WHEN OTHER
            PERFORM ADD-ATOM
            PERFORM ESC-LIT-ORD
            PERFORM SET-ORD
    END-EVALUATE
    ADD 1 TO k.

*> [...] at k
PARSE-CLASS.
    ADD 1 TO k
    MOVE 0 TO w-neg
    PERFORM GET-CH
    IF w-ch = "^"
        MOVE 1 TO w-neg
        ADD 1 TO k
    END-IF
    PERFORM ADD-ATOM
    MOVE 1 TO w-first
    MOVE 0 TO w-closed
    PERFORM UNTIL k >= pat-e OR w-closed = 1
        PERFORM GET-CH
        EVALUATE TRUE
            WHEN w-ch = "]" AND w-first = 0
                MOVE 1 TO w-closed
                ADD 1 TO k
            WHEN w-ch = "\"
                ADD 1 TO k
                IF k >= pat-e
                    CALL "unsupported" USING "preg_match with a trailing backslash\"
                    GOBACK
                END-IF
                PERFORM GET-CH
                EVALUATE TRUE
                    WHEN w-ch = "d" OR w-ch = "D" OR w-ch = "w" OR w-ch = "W"
                         OR w-ch = "s" OR w-ch = "S"
                        PERFORM SET-ESC
                    WHEN OTHER
                        PERFORM ESC-LIT-ORD
                        PERFORM SET-ORD
                END-EVALUATE
                ADD 1 TO k
            WHEN OTHER
                COMPUTE w-lo = FUNCTION ORD(w-ch)
                ADD 1 TO k
                PERFORM GET-CH
                MOVE 0 TO w-in
                IF w-ch = "-" AND k + 1 < pat-e
                    PERFORM PEEK-CH
                    IF w-ch2 NOT = "]" MOVE 1 TO w-in END-IF
                END-IF
                IF w-in = 1
                    ADD 1 TO k
                    PERFORM GET-CH
                    COMPUTE w-hi = FUNCTION ORD(w-ch)
                    ADD 1 TO k
                    PERFORM SET-RANGE
                ELSE
                    MOVE w-lo TO w-ord
                    PERFORM SET-ORD
                END-IF
        END-EVALUATE
        MOVE 0 TO w-first
    END-PERFORM
    IF w-closed = 0
        CALL "unsupported" USING "preg_match with an unterminated class\"
        GOBACK
    END-IF
    IF w-neg = 1
        PERFORM VARYING w-ord FROM 1 BY 1 UNTIL w-ord > 256
            IF PR-SET(PR-NATOMS)(w-ord:1) = '1'
                MOVE '0' TO PR-SET(PR-NATOMS)(w-ord:1)
            ELSE
                MOVE '1' TO PR-SET(PR-NATOMS)(w-ord:1)
            END-IF
        END-PERFORM
    END-IF.

*> * + ? {n} {n,} {n,m} at k: applies to the last atom
PARSE-QUANT.
    IF PR-NATOMS = 0
        CALL "unsupported" USING "preg_match with a quantifier on nothing\"
        GOBACK
    END-IF
    IF PR-TYPE(PR-NATOMS) NOT = 1
        CALL "unsupported" USING "preg_match with a quantifier on an anchor\"
        GOBACK
    END-IF
    PERFORM GET-CH
    EVALUATE w-ch
        WHEN "*"
            MOVE 0 TO PR-MIN(PR-NATOMS)
            MOVE -1 TO PR-MAX(PR-NATOMS)
            ADD 1 TO k
        WHEN "+"
            MOVE 1 TO PR-MIN(PR-NATOMS)
            MOVE -1 TO PR-MAX(PR-NATOMS)
            ADD 1 TO k
        WHEN "?"
            MOVE 0 TO PR-MIN(PR-NATOMS)
            MOVE 1 TO PR-MAX(PR-NATOMS)
            ADD 1 TO k
        WHEN OTHER
            ADD 1 TO k
            MOVE 0 TO w-n1
            MOVE 0 TO w-nd
            PERFORM UNTIL k >= pat-e
                PERFORM GET-CH
                IF w-ch >= "0" AND w-ch <= "9"
                    COMPUTE w-dig = FUNCTION ORD(w-ch) - 49
                    COMPUTE w-n1 = w-n1 * 10 + w-dig
                    ADD 1 TO w-nd
                    ADD 1 TO k
                ELSE
                    EXIT PERFORM
                END-IF
            END-PERFORM
            IF w-nd = 0
                CALL "unsupported" USING "preg_match with this brace quantifier\"
                GOBACK
            END-IF
            MOVE w-n1 TO PR-MIN(PR-NATOMS)
            MOVE w-n1 TO PR-MAX(PR-NATOMS)
            PERFORM GET-CH
            IF w-ch = ","
                ADD 1 TO k
                MOVE 0 TO w-n2
                MOVE 0 TO w-nd
                PERFORM UNTIL k >= pat-e
                    PERFORM GET-CH
                    IF w-ch >= "0" AND w-ch <= "9"
                        COMPUTE w-dig = FUNCTION ORD(w-ch) - 49
                        COMPUTE w-n2 = w-n2 * 10 + w-dig
                        ADD 1 TO w-nd
                        ADD 1 TO k
                    ELSE
                        EXIT PERFORM
                    END-IF
                END-PERFORM
                IF w-nd = 0
                    MOVE -1 TO PR-MAX(PR-NATOMS)
                ELSE
                    MOVE w-n2 TO PR-MAX(PR-NATOMS)
                END-IF
                PERFORM GET-CH
            END-IF
            IF w-ch NOT = "}"
                CALL "unsupported" USING "preg_match with this brace quantifier\"
                GOBACK
            END-IF
            ADD 1 TO k
    END-EVALUATE
    PERFORM GET-CH
    IF w-ch = "?" OR w-ch = "+"
        CALL "unsupported" USING "preg_match with a lazy or possessive quantifier\"
        GOBACK
    END-IF.
END PROGRAM bi_preg_match.

>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. pr_match IS RECURSIVE.
*> Does the compiled pattern match at atoms ai.. from subject position ps?
*> res is 1 when the rest of the pattern (through its end) matches there.
*> Greedy: the atom takes as many repeats as it can, then gives them back.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "state.cpy".
COPY "preg.cpy".
LOCAL-STORAGE SECTION.
01 l-next BINARY-LONG.
01 l-npos BINARY-LONG.
01 l-n    BINARY-LONG.
01 l-k    BINARY-LONG.
01 l-sub  BINARY-LONG.
01 l-go   BINARY-LONG.
01 l-code BINARY-LONG.
LINKAGE SECTION.
01 ai  BINARY-LONG.
01 ps  BINARY-LONG.
01 res BINARY-LONG.
PROCEDURE DIVISION USING ai ps res.
    MOVE 0 TO res
    IF ai > PR-NATOMS
        MOVE 1 TO res
        GOBACK
    END-IF
    EVALUATE PR-TYPE(ai)
        WHEN 2
            IF ps = 1
                PERFORM NEXT-ATOM
            END-IF
        WHEN 3
            IF ps = PR-SUBJ-LEN + 1
                PERFORM NEXT-ATOM
            END-IF
        WHEN OTHER
            PERFORM SET-RUN
    END-EVALUATE
    GOBACK.

NEXT-ATOM.
    COMPUTE l-next = ai + 1
    MOVE ps TO l-npos
    CALL "pr_match" USING l-next l-npos l-sub
    MOVE l-sub TO res.

*> count the repeats of atom ai at ps (up to its maximum), then try the rest
SET-RUN.
    MOVE 0 TO l-n
    MOVE 1 TO l-go
    PERFORM UNTIL l-go = 0
        IF (PR-MAX(ai) >= 0 AND l-n >= PR-MAX(ai)) OR ps + l-n > PR-SUBJ-LEN
            MOVE 0 TO l-go
        ELSE
            COMPUTE l-code = FUNCTION ORD(g-heap(PR-SUBJ-H + ps + l-n - 1:1))
            IF PR-SET(ai)(l-code:1) = '1'
                ADD 1 TO l-n
            ELSE
                MOVE 0 TO l-go
            END-IF
        END-IF
    END-PERFORM
    PERFORM VARYING l-k FROM l-n BY -1
            UNTIL l-k < PR-MIN(ai) OR res = 1
        COMPUTE l-npos = ps + l-k
        COMPUTE l-next = ai + 1
        CALL "pr_match" USING l-next l-npos l-sub
        MOVE l-sub TO res
    END-PERFORM.
END PROGRAM pr_match.
