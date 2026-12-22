>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_exec.
*> pcre_exec: search with the compiled program rr-pat from byte rr-start of
*> the subject (RX-RUN, preg.cpy). A backtracking matcher with its own stack,
*> so it does not recurse, and it runs no PHP code.
*> The steps it may take are limited, as PHP's pcre.backtrack_limit does.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
78 BT-MAX       VALUE 200000.
78 STEP-MAX     VALUE 1000000.      *> backtracks at one start position
78 TOTAL-MAX    VALUE 30000000.     *> and over the whole search
78 K-CHOICE VALUE 1.      *> a = instruction, b = position
78 K-SLOT   VALUE 2.      *> a = capture slot, b = its old value
78 K-REG    VALUE 3.      *> a = register, b = its old value
78 K-GREEDY VALUE 4.      *> a = continuation, b = position, ccp = least position
78 K-LAZY   VALUE 5.      *> a = REP instruction, b = position, ccp = count
01 bt-stack.
   05 bt OCCURS 200000 TIMES.
      10 bt-k BINARY-LONG.
      10 bt-a BINARY-LONG.
      10 bt-b BINARY-LONG.
      10 bt-c BINARY-LONG.
01 btop      BINARY-LONG.
01 reg BINARY-LONG OCCURS 2000 TIMES.
01 bx PIC X.
01 bn REDEFINES bx BINARY-CHAR UNSIGNED.
01 sh       BINARY-LONG.
01 sl       BINARY-LONG.
01 utf      BINARY-LONG.
01 anchor   BINARY-LONG.
01 first-c  BINARY-LONG.
01 nslot    BINARY-LONG.
01 sp-at    BINARY-LONG.    *> start position of the attempt
01 pc       BINARY-LONG.
01 spos      BINARY-LONG.    *> bytes from the start of the subject
01 npos     BINARY-LONG.
01 q        BINARY-LONG.
01 ap       BINARY-LONG.
01 m        BINARY-LONG.
01 cnt      BINARY-LONG.
01 minpos   BINARY-LONG.
01 i        BINARY-LONG.
01 j        BINARY-LONG.
01 w        BINARY-LONG.
01 x        BINARY-LONG.
01 n        BINARY-LONG.
01 st       BINARY-LONG.
01 en       BINARY-LONG.
01 ln       BINARY-LONG.
01 cp       BINARY-LONG.
01 cp2      BINARY-LONG.
01 cpx      BINARY-LONG.
01 at-pos   BINARY-LONG.
01 flag     BINARY-LONG.
01 w-prev   BINARY-LONG.
01 w-cur    BINARY-LONG.
01 steps    BINARY-LONG.
01 total    BINARY-LONG.
01 word-prop BINARY-LONG VALUE 40.
PROCEDURE DIVISION.
    MOVE 0 TO rr-found total
    MOVE rr-sh TO sh
    MOVE rr-sl TO sl
    MOVE pt-utf(rr-pat) TO utf
    MOVE pt-anchor(rr-pat) TO anchor
    MOVE pt-first(rr-pat) TO first-c
    COMPUTE nslot = 2 * pt-ncap(rr-pat) + 2
    MOVE pt-need(rr-pat) TO n
    IF n >= 0
        IF NOT (rs-sh = sh AND rs-sl = sl AND rs-byte = n AND rs-at >= rr-start)
            MOVE sh TO rs-sh
            MOVE sl TO rs-sl
            MOVE n TO rs-byte
            MOVE -1 TO rs-at
            PERFORM VARYING j FROM rr-start BY 1 UNTIL j >= sl
                MOVE g-heap(sh + j:1) TO bx
                IF bn = n
                    MOVE j TO rs-at
                    EXIT PERFORM
                END-IF
            END-PERFORM
            IF rs-at < 0 GOBACK END-IF
        END-IF
    END-IF
    MOVE rr-start TO sp-at
    PERFORM UNTIL sp-at > sl
        MOVE 1 TO flag
        IF first-c > 0
            PERFORM UNTIL sp-at >= sl
                MOVE g-heap(sh + sp-at:1) TO bx
                IF cls-map(first-c)(bn + 1:1) = "1" EXIT PERFORM END-IF
                IF anchor = 1 EXIT PERFORM END-IF
                ADD 1 TO sp-at
            END-PERFORM
            IF sp-at >= sl
                EXIT PERFORM
            END-IF
            IF cls-map(first-c)(bn + 1:1) NOT = "1"
                MOVE 0 TO flag
            END-IF
        END-IF
        IF anchor = 2 AND sp-at > rr-start
            MOVE g-heap(sh + sp-at - 1:1) TO bx
            IF bn NOT = 10 MOVE 0 TO flag END-IF
        END-IF
        IF utf = 1 AND sp-at < sl AND sp-at > rr-start
            MOVE g-heap(sh + sp-at:1) TO bx
            IF bn >= 128 AND bn < 192 MOVE 0 TO flag END-IF
        END-IF
        IF flag = 1
            PERFORM ATTEMPT THRU ATTEMPT-END
            IF rr-found NOT = 0 EXIT PERFORM END-IF
        END-IF
        IF anchor = 1 EXIT PERFORM END-IF
        ADD 1 TO sp-at
    END-PERFORM
    IF rr-found = 1
        PERFORM VARYING rr-count FROM pt-ncap(rr-pat) BY -1 UNTIL rr-count = 0
            IF rr-ov(2 * rr-count + 2) >= 0 EXIT PERFORM END-IF
        END-PERFORM
        ADD 1 TO rr-count
    END-IF
    GOBACK.

ATTEMPT.
    MOVE 0 TO btop steps
    MOVE sp-at TO spos
    MOVE pt-start(rr-pat) TO pc
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > nslot
        MOVE -1 TO rr-ov(i)
    END-PERFORM
    MOVE sp-at TO rr-ov(1).

NEXT-OP.
    IF btop > BT-MAX - 8
        MOVE 6 TO rx-error
        MOVE -1 TO rr-found
        GO TO ATTEMPT-END
    END-IF
    GO TO X-MATCH X-CHAR X-STR X-CHARI X-SET X-ONE X-ONE X-ONE
          X-REP X-SPLIT X-JMP X-MARK X-CLOSE X-LOOP X-BOL X-MBOL
          X-EOL X-MEOL X-EOS X-WORDB X-NWORDB X-GSTART X-BACKREF
          X-ANYNL X-ATOMBEG X-ATOMEND X-LOOKBEG X-LOOKEND X-NLOOKBEG
          X-NLOOKEND X-BACK X-SETSTART X-COND BACKTRACK
        DEPENDING ON rx-op(pc).
    GO TO BACKTRACK.

X-MATCH.
    IF rr-notempty = 1 AND spos = rr-start AND sp-at = rr-start
        GO TO BACKTRACK
    END-IF
    MOVE spos TO rr-ov(2)
    MOVE 1 TO rr-found
    GO TO ATTEMPT-END.

X-CHAR.
    IF spos < sl
        MOVE g-heap(sh + spos:1) TO bx
        IF bn = rx-a(pc)
            ADD 1 TO spos
            ADD 1 TO pc
            GO TO NEXT-OP
        END-IF
    END-IF
    GO TO BACKTRACK.

X-STR.
    IF spos + rx-b(pc) <= sl
        IF g-heap(sh + spos:rx-b(pc)) = rx-lit(rx-a(pc):rx-b(pc))
            ADD rx-b(pc) TO spos
            ADD 1 TO pc
            GO TO NEXT-OP
        END-IF
    END-IF
    GO TO BACKTRACK.

X-CHARI.
    IF spos < sl
        MOVE g-heap(sh + spos:1) TO bx
        IF bn = rx-a(pc) OR bn = rx-b(pc)
            ADD 1 TO spos
            ADD 1 TO pc
            GO TO NEXT-OP
        END-IF
    END-IF
    GO TO BACKTRACK.

X-SET.
    IF spos < sl
        MOVE g-heap(sh + spos:1) TO bx
        IF cls-map(rx-a(pc))(bn + 1:1) = "1"
            ADD 1 TO spos
            ADD 1 TO pc
            GO TO NEXT-OP
        END-IF
    END-IF
    GO TO BACKTRACK.

*> ANY, ALLANY, USET
X-ONE.
    MOVE pc TO ap
    PERFORM TRY-ATOM
    IF m = 0 GO TO BACKTRACK END-IF
    MOVE npos TO spos
    ADD 1 TO pc
    GO TO NEXT-OP.

X-REP.
    COMPUTE ap = pc + 1
    MOVE 0 TO cnt
    MOVE 1 TO m
    PERFORM UNTIL cnt >= rx-a(pc)
        PERFORM TRY-ATOM
        IF m = 0 EXIT PERFORM END-IF
        MOVE npos TO spos
        ADD 1 TO cnt
    END-PERFORM
    IF m = 0 GO TO BACKTRACK END-IF
    IF rx-c(pc) = 2
        IF rx-b(pc) < 0 OR cnt < rx-b(pc)
            ADD 1 TO btop
            MOVE K-LAZY TO bt-k(btop)
            MOVE pc TO bt-a(btop)
            MOVE spos TO bt-b(btop)
            MOVE cnt TO bt-c(btop)
        END-IF
        ADD 2 TO pc
        GO TO NEXT-OP
    END-IF
    MOVE spos TO minpos
    IF rx-op(ap) = RX-OP-ALLANY AND rx-b(pc) < 0
        MOVE sl TO spos
    ELSE
        PERFORM UNTIL rx-b(pc) >= 0 AND cnt >= rx-b(pc)
            PERFORM TRY-ATOM
            IF m = 0 EXIT PERFORM END-IF
            MOVE npos TO spos
            ADD 1 TO cnt
        END-PERFORM
    END-IF
    IF rx-c(pc) = 1 AND spos > minpos
        ADD 1 TO btop
        MOVE K-GREEDY TO bt-k(btop)
        COMPUTE bt-a(btop) = pc + 2
        MOVE spos TO bt-b(btop)
        MOVE minpos TO bt-c(btop)
    END-IF
    ADD 2 TO pc
    GO TO NEXT-OP.

X-SPLIT.
    ADD 1 TO btop
    MOVE K-CHOICE TO bt-k(btop)
    COMPUTE bt-a(btop) = pc + rx-b(pc)
    MOVE spos TO bt-b(btop)
    ADD rx-a(pc) TO pc
    GO TO NEXT-OP.

X-JMP.
    ADD rx-a(pc) TO pc
    GO TO NEXT-OP.

X-MARK.
    MOVE rx-a(pc) TO x
    MOVE spos TO w
    PERFORM SET-REG
    ADD 1 TO pc
    GO TO NEXT-OP.

X-CLOSE.
    COMPUTE x = 2 * rx-a(pc) + 1
    MOVE reg(rx-b(pc)) TO w
    PERFORM SET-SLOT
    ADD 1 TO x
    MOVE spos TO w
    PERFORM SET-SLOT
    ADD 1 TO pc
    GO TO NEXT-OP.

X-LOOP.
    IF spos = reg(rx-a(pc))
        ADD rx-b(pc) TO pc
    ELSE
        ADD rx-c(pc) TO pc
    END-IF
    GO TO NEXT-OP.

X-BOL.
    IF spos NOT = 0 GO TO BACKTRACK END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-MBOL.
    IF spos > 0
        IF spos >= sl GO TO BACKTRACK END-IF
        MOVE g-heap(sh + spos - 1:1) TO bx
        IF bn NOT = 10 GO TO BACKTRACK END-IF
    END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-EOL.
    IF spos < sl
        IF spos < sl - 1 GO TO BACKTRACK END-IF
        MOVE g-heap(sh + spos:1) TO bx
        IF bn NOT = 10 GO TO BACKTRACK END-IF
    END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-MEOL.
    IF spos < sl
        MOVE g-heap(sh + spos:1) TO bx
        IF bn NOT = 10 GO TO BACKTRACK END-IF
    END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-EOS.
    IF spos < sl GO TO BACKTRACK END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-WORDB.
    PERFORM AT-BOUNDARY
    IF w-prev = w-cur GO TO BACKTRACK END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-NWORDB.
    PERFORM AT-BOUNDARY
    IF w-prev NOT = w-cur GO TO BACKTRACK END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-GSTART.
    IF spos NOT = rr-start GO TO BACKTRACK END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-BACKREF.
    MOVE rr-ov(2 * rx-a(pc) + 1) TO st
    MOVE rr-ov(2 * rx-a(pc) + 2) TO en
    IF st < 0 OR en < 0 GO TO BACKTRACK END-IF
    COMPUTE ln = en - st
    IF ln = 0
        ADD 1 TO pc
        GO TO NEXT-OP
    END-IF
    IF rx-b(pc) = 0
        IF spos + ln > sl GO TO BACKTRACK END-IF
        IF g-heap(sh + spos:ln) NOT = g-heap(sh + st:ln) GO TO BACKTRACK END-IF
        ADD ln TO spos
        ADD 1 TO pc
        GO TO NEXT-OP
    END-IF
    *> caseless: character by character
    MOVE st TO j
    MOVE 1 TO m
    PERFORM UNTIL j >= en
        IF spos >= sl
            MOVE 0 TO m
            EXIT PERFORM
        END-IF
        MOVE j TO at-pos
        PERFORM DECODE
        MOVE cp TO cp2
        MOVE npos TO j
        MOVE spos TO at-pos
        PERFORM DECODE
        PERFORM SAME-LETTER
        IF m = 0 EXIT PERFORM END-IF
        MOVE npos TO spos
    END-PERFORM
    IF m = 0 GO TO BACKTRACK END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-ANYNL.
    IF spos >= sl GO TO BACKTRACK END-IF
    MOVE g-heap(sh + spos:1) TO bx
    EVALUATE TRUE
        WHEN bn = 13
            ADD 1 TO spos
            IF spos < sl
                MOVE g-heap(sh + spos:1) TO bx
                IF bn = 10 ADD 1 TO spos END-IF
            END-IF
        WHEN bn >= 10 AND bn <= 12
            ADD 1 TO spos
        WHEN bn = 133 AND utf = 0
            ADD 1 TO spos
        WHEN utf = 1 AND (bn = 194 OR bn = 226)
            MOVE spos TO at-pos
            PERFORM DECODE
            IF cp NOT = 133 AND cp NOT = 8232 AND cp NOT = 8233
                GO TO BACKTRACK
            END-IF
            MOVE npos TO spos
        WHEN OTHER
            GO TO BACKTRACK
    END-EVALUATE
    ADD 1 TO pc
    GO TO NEXT-OP.

X-ATOMBEG.
    MOVE rx-a(pc) TO x
    COMPUTE w = btop + 1
    PERFORM SET-REG
    ADD 1 TO pc
    GO TO NEXT-OP.

X-ATOMEND.
    MOVE reg(rx-a(pc)) TO n
    PERFORM CUT
    ADD 1 TO pc
    GO TO NEXT-OP.

X-LOOKBEG.
    MOVE rx-b(pc) TO x
    MOVE spos TO w
    PERFORM SET-REG
    MOVE rx-a(pc) TO x
    COMPUTE w = btop + 1
    PERFORM SET-REG
    ADD 1 TO pc
    GO TO NEXT-OP.

X-LOOKEND.
    MOVE reg(rx-a(pc)) TO n
    PERFORM CUT
    MOVE reg(rx-b(pc)) TO spos
    ADD 1 TO pc
    GO TO NEXT-OP.

X-NLOOKBEG.
    ADD 1 TO btop
    MOVE K-CHOICE TO bt-k(btop)
    COMPUTE bt-a(btop) = pc + rx-a(pc)
    MOVE spos TO bt-b(btop)
    MOVE rx-b(pc) TO x
    MOVE btop TO w
    PERFORM SET-REG
    ADD 1 TO pc
    GO TO NEXT-OP.

*> the body of a negative look matched: forget all it did, and fail
X-NLOOKEND.
    MOVE reg(rx-b(pc)) TO n
    PERFORM UNTIL btop < n
        EVALUATE bt-k(btop)
            WHEN K-SLOT MOVE bt-b(btop) TO rr-ov(bt-a(btop))
            WHEN K-REG MOVE bt-b(btop) TO reg(bt-a(btop))
        END-EVALUATE
        SUBTRACT 1 FROM btop
    END-PERFORM
    GO TO BACKTRACK.

X-BACK.
    MOVE 0 TO i
    PERFORM UNTIL i >= rx-a(pc) OR spos <= 0
        PERFORM BACK-ONE
        ADD 1 TO i
    END-PERFORM
    IF i < rx-a(pc) GO TO BACKTRACK END-IF
    ADD 1 TO pc
    GO TO NEXT-OP.

X-SETSTART.
    MOVE 1 TO x
    MOVE spos TO w
    PERFORM SET-SLOT
    ADD 1 TO pc
    GO TO NEXT-OP.

X-COND.
    IF rr-ov(2 * rx-a(pc) + 2) >= 0
        ADD 1 TO pc
    ELSE
        ADD rx-b(pc) TO pc
    END-IF
    GO TO NEXT-OP.

BACKTRACK.
    IF btop = 0 GO TO ATTEMPT-END END-IF
    EVALUATE bt-k(btop)
        WHEN K-SLOT
            MOVE bt-b(btop) TO rr-ov(bt-a(btop))
            SUBTRACT 1 FROM btop
            GO TO BACKTRACK
        WHEN K-REG
            MOVE bt-b(btop) TO reg(bt-a(btop))
            SUBTRACT 1 FROM btop
            GO TO BACKTRACK
    END-EVALUATE
    ADD 1 TO steps total
    IF steps > STEP-MAX OR total > TOTAL-MAX
        MOVE 2 TO rx-error
        MOVE -1 TO rr-found
        GO TO ATTEMPT-END
    END-IF
    EVALUATE bt-k(btop)
        WHEN K-CHOICE
            MOVE bt-a(btop) TO pc
            MOVE bt-b(btop) TO spos
            SUBTRACT 1 FROM btop
        WHEN K-GREEDY
            MOVE bt-a(btop) TO pc
            MOVE bt-b(btop) TO spos
            MOVE bt-c(btop) TO minpos
            PERFORM BACK-ONE
            *> pass over positions where a following literal cannot start
            MOVE pc TO q
            IF rx-op(q) = RX-OP-CLOSE ADD 1 TO q END-IF
            IF rx-op(q) = RX-OP-CHAR OR RX-OP-STR
                IF rx-op(q) = RX-OP-CHAR
                    MOVE rx-a(q) TO w
                ELSE
                    MOVE rx-lit(rx-a(q):1) TO bx
                    MOVE bn TO w
                END-IF
                PERFORM UNTIL spos <= minpos
                    MOVE g-heap(sh + spos:1) TO bx
                    IF bn = w EXIT PERFORM END-IF
                    SUBTRACT 1 FROM spos
                END-PERFORM
            END-IF
            IF spos <= minpos
                SUBTRACT 1 FROM btop
            ELSE
                MOVE spos TO bt-b(btop)
            END-IF
        WHEN K-LAZY
            MOVE bt-a(btop) TO pc
            MOVE bt-b(btop) TO spos
            MOVE bt-c(btop) TO cnt
            COMPUTE ap = pc + 1
            PERFORM TRY-ATOM
            IF m = 0
                SUBTRACT 1 FROM btop
                GO TO BACKTRACK
            END-IF
            MOVE npos TO spos
            ADD 1 TO cnt
            IF rx-b(pc) >= 0 AND cnt >= rx-b(pc)
                SUBTRACT 1 FROM btop
            ELSE
                MOVE spos TO bt-b(btop)
                MOVE cnt TO bt-c(btop)
            END-IF
            ADD 2 TO pc
    END-EVALUATE
    GO TO NEXT-OP.

ATTEMPT-END.
    CONTINUE.

*> ---- helpers ------------------------------------------------------------
SET-SLOT.
    ADD 1 TO btop
    MOVE K-SLOT TO bt-k(btop)
    MOVE x TO bt-a(btop)
    MOVE rr-ov(x) TO bt-b(btop)
    MOVE w TO rr-ov(x).

SET-REG.
    ADD 1 TO btop
    MOVE K-REG TO bt-k(btop)
    MOVE x TO bt-a(btop)
    MOVE reg(x) TO bt-b(btop)
    MOVE w TO reg(x).

*> drop the choices made since depth n, keeping what undoes captures
CUT.
    COMPUTE j = n - 1
    PERFORM VARYING i FROM n BY 1 UNTIL i > btop
        IF bt-k(i) = K-SLOT OR bt-k(i) = K-REG
            ADD 1 TO j
            MOVE bt(i) TO bt(j)
        END-IF
    END-PERFORM
    MOVE j TO btop.

*> the character at at-pos: cp, and npos past it
DECODE.
    MOVE g-heap(sh + at-pos:1) TO bx
    MOVE bn TO cp
    COMPUTE npos = at-pos + 1
    IF utf = 1 AND cp >= 192
        EVALUATE TRUE
            WHEN cp >= 240 SUBTRACT 240 FROM cp MOVE 3 TO n
            WHEN cp >= 224 SUBTRACT 224 FROM cp MOVE 2 TO n
            WHEN OTHER SUBTRACT 192 FROM cp MOVE 1 TO n
        END-EVALUATE
        PERFORM n TIMES
            IF npos < sl
                MOVE g-heap(sh + npos:1) TO bx
                COMPUTE cp = cp * 64 + bn - 128
                ADD 1 TO npos
            END-IF
        END-PERFORM
    END-IF.

*> does the one-character atom at ap match at spos? m, npos
TRY-ATOM.
    MOVE 0 TO m
    IF spos < sl
        MOVE g-heap(sh + spos:1) TO bx
        COMPUTE npos = spos + 1
        EVALUATE rx-op(ap)
            WHEN RX-OP-CHAR
                IF bn = rx-a(ap) MOVE 1 TO m END-IF
            WHEN RX-OP-CHARI
                IF bn = rx-a(ap) OR bn = rx-b(ap) MOVE 1 TO m END-IF
            WHEN RX-OP-SET
                IF cls-map(rx-a(ap))(bn + 1:1) = "1" MOVE 1 TO m END-IF
            WHEN RX-OP-ANY
                IF bn NOT = 10
                    MOVE 1 TO m
                    IF utf = 1 AND bn >= 192
                        MOVE spos TO at-pos
                        PERFORM DECODE
                    END-IF
                END-IF
            WHEN RX-OP-ALLANY
                MOVE 1 TO m
                IF utf = 1 AND bn >= 192
                    MOVE spos TO at-pos
                    PERFORM DECODE
                END-IF
            WHEN RX-OP-USET
                IF bn < 128
                    IF cls-map(rx-a(ap))(bn + 1:1) = "1" MOVE 1 TO m END-IF
                ELSE
                    MOVE spos TO at-pos
                    PERFORM DECODE
                    IF cp < 256
                        IF cls-map(rx-a(ap))(cp + 1:1) = "1" MOVE 1 TO m END-IF
                    ELSE
                        CALL "pcre_clstest" USING rx-a(ap) cp utf m
                    END-IF
                END-IF
        END-EVALUATE
    END-IF.

BACK-ONE.
    SUBTRACT 1 FROM spos
    IF utf = 1
        PERFORM UNTIL spos <= 0
            MOVE g-heap(sh + spos:1) TO bx
            IF bn < 128 OR bn >= 192 EXIT PERFORM END-IF
            SUBTRACT 1 FROM spos
        END-PERFORM
    END-IF.

*> is the character at at-pos a word character? flag
IS-WORD.
    PERFORM DECODE
    MOVE 0 TO flag
    IF (cp >= 48 AND cp <= 57) OR (cp >= 65 AND cp <= 90)
       OR (cp >= 97 AND cp <= 122) OR cp = 95
        MOVE 1 TO flag
    ELSE
        IF utf = 1 AND cp >= 128
            CALL "pcre_uprop" USING cp word-prop flag OMITTED
        END-IF
    END-IF.

AT-BOUNDARY.
    MOVE 0 TO w-prev w-cur
    IF spos > 0
        MOVE spos TO q
        PERFORM BACK-ONE
        MOVE spos TO at-pos
        MOVE q TO spos
        PERFORM IS-WORD
        MOVE flag TO w-prev
    END-IF
    IF spos < sl
        MOVE spos TO at-pos
        PERFORM IS-WORD
        MOVE flag TO w-cur
    END-IF.

*> m = 1 when cp and cp2 differ at most in case
SAME-LETTER.
    MOVE 1 TO m
    IF cp = cp2 EXIT PARAGRAPH END-IF
    IF utf = 0
        IF cp >= 65 AND cp <= 90 ADD 32 TO cp END-IF
        IF cp2 >= 65 AND cp2 <= 90 ADD 32 TO cp2 END-IF
        IF cp NOT = cp2 MOVE 0 TO m END-IF
        EXIT PARAGRAPH
    END-IF
    MOVE cp TO cpx
    PERFORM 4 TIMES
        CALL "pcre_fold" USING cpx cpx
        IF cpx = cp2 EXIT PARAGRAPH END-IF
    END-PERFORM
    MOVE 0 TO m.
END PROGRAM pcre_exec.

*> pcre_clstest class code-point utf flag: is the code point in the class?
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_clstest.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "preg.cpy".
01 ccp     BINARY-LONG.
01 nxt   BINARY-LONG.
01 i     BINARY-LONG.
01 in-it BINARY-LONG.
01 has   BINARY-LONG.
01 xwd   BINARY-LONG VALUE 40.
01 xsp   BINARY-LONG VALUE 41.
LINKAGE SECTION.
01 p-cls  BINARY-LONG.
01 p-cp   BINARY-LONG.
01 p-utf  BINARY-LONG.
01 p-flag BINARY-LONG.
PROCEDURE DIVISION USING p-cls p-cp p-utf p-flag.
    MOVE p-cp TO ccp
    PERFORM ITEMS
    IF in-it = 0 AND cls-icase(p-cls) = 1
        IF p-utf = 1
            CALL "pcre_fold" USING ccp nxt
            PERFORM UNTIL nxt = p-cp OR in-it = 1
                MOVE nxt TO ccp
                PERFORM ITEMS
                CALL "pcre_fold" USING ccp nxt
            END-PERFORM
        ELSE
            IF p-cp >= 65 AND p-cp <= 90
                COMPUTE ccp = p-cp + 32
                PERFORM ITEMS
            END-IF
            IF p-cp >= 97 AND p-cp <= 122
                COMPUTE ccp = p-cp - 32
                PERFORM ITEMS
            END-IF
        END-IF
    END-IF
    IF cls-neg(p-cls) = 1
        COMPUTE p-flag = 1 - in-it
    ELSE
        MOVE in-it TO p-flag
    END-IF
    GOBACK.

ITEMS.
    MOVE 0 TO in-it
    PERFORM VARYING i FROM cls-first(p-cls) BY 1
            UNTIL i >= cls-first(p-cls) + cls-cnt(p-cls) OR in-it = 1
        EVALUATE it-kind(i)
            WHEN 1
                IF ccp >= it-lo(i) AND ccp <= it-hi(i) MOVE 1 TO in-it END-IF
            WHEN 2
                CALL "pcre_uprop" USING ccp it-lo(i) in-it OMITTED
            WHEN 3
                CALL "pcre_uprop" USING ccp it-lo(i) has OMITTED
                COMPUTE in-it = 1 - has
            WHEN 4
                CALL "pcre_uprop" USING ccp xwd has OMITTED
                IF has = 0 AND ccp NOT = 95 MOVE 1 TO in-it END-IF
            WHEN 5
                CALL "pcre_uprop" USING ccp xsp has OMITTED
                IF has = 0 AND NOT (ccp >= 9 AND ccp <= 13) AND ccp NOT = 133
                    MOVE 1 TO in-it
                END-IF
        END-EVALUATE
    END-PERFORM.
END PROGRAM pcre_clstest.
