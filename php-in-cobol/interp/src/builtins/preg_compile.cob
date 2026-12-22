>>SOURCE FORMAT IS FREE
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_compile.
*> pcre_compile pattern-cell function-name(32) slot message(400) length+1:
*> the compiled program of a PHP pattern ("/body/flags"), from the cache or
*> compiled now. For a bad pattern it sets preg_last_error, returns slot 0 and
*> the warning's text; pcre_get (below) is the entry that raises it. It runs
*> no PHP code, so it need not be recursive.
*> The parser emits instructions as it reads (preg.cpy); an alternative or a
*> quantifier then inserts a jump before, or copies, the block just emitted.
*> Open groups are on a stack of their own, so the parser does not recurse.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
01 bx PIC X.
01 bn REDEFINES bx BINARY-CHAR UNSIGNED.
*> the pattern string, and the body between the delimiters
01 sh       BINARY-LONG.
01 sl       BINARY-LONG.
01 bh       BINARY-LONG.
01 blen     BINARY-LONG.
01 p        BINARY-LONG.
01 at-p     BINARY-LONG.
01 cx       BINARY-LONG.      *> byte at p, -1 past the end
01 ch1      BINARY-LONG.
01 ch2      BINARY-LONG.
01 pk       BINARY-LONG.
01 cp       BINARY-LONG.
01 cp2      BINARY-LONG.
01 dlm      BINARY-LONG.
01 edlm     BINARY-LONG.
01 lvl      BINARY-LONG.
01 found    BINARY-LONG.
01 i        BINARY-LONG.
01 j        BINARY-LONG.
01 k        BINARY-LONG.
01 n        BINARY-LONG.
01 w        BINARY-LONG.
*> flags
01 flags.
   05 f-i BINARY-LONG.
   05 f-m BINARY-LONG.
   05 f-s BINARY-LONG.
   05 f-x BINARY-LONG.
   05 f-ungreedy BINARY-LONG.
   05 f-n BINARY-LONG.
01 old-flags PIC X(24).
01 f-u      BINARY-LONG.
01 f-dend   BINARY-LONG.
01 f-anch   BINARY-LONG.
01 flag-val BINARY-LONG.
*> open groups; entry 1 is the whole pattern
01 depth    BINARY-LONG.
01 grp OCCURS 250 TIMES.
   05 g-type  BINARY-LONG.
   05 g-start BINARY-LONG.
   05 g-alt   BINARY-LONG.    *> first instruction of the current alternative
   05 g-chain BINARY-LONG.    *> jumps to the group's end, linked through rx-a
   05 g-num   BINARY-LONG.
   05 g-reg   BINARY-LONG.
   05 g-reg2  BINARY-LONG.
   05 g-base  BINARY-LONG.    *> branch reset: captures before the group
   05 g-max   BINARY-LONG.
   05 g-nalt  BINARY-LONG.
   05 g-open  BINARY-LONG.    *> offset of the "(", 1-based
   05 g-flags PIC X(24).
78 G-TOP      VALUE 0.
78 G-CAP      VALUE 1.
78 G-PLAIN    VALUE 2.
78 G-ATOMIC   VALUE 3.
78 G-AHEAD    VALUE 4.
78 G-NAHEAD   VALUE 5.
78 G-BEHIND   VALUE 6.
78 G-NBEHIND  VALUE 7.
78 G-COND     VALUE 8.
78 G-RESET    VALUE 9.
01 ncap     BINARY-LONG.
01 nreg     BINARY-LONG.
01 atom-s   BINARY-LONG.      *> first instruction of the last atom
01 atom-ok  BINARY-LONG.      *> 1 when a quantifier may follow
01 merge-ok BINARY-LONG.      *> 1 when the last atom is a literal to extend
01 op-v     BINARY-LONG.
01 a-v      BINARY-LONG.
01 b-v      BINARY-LONG.
01 c-v      BINARY-LONG.
*> quantifier
01 q-min    BINARY-LONG.
01 q-max    BINARY-LONG.
01 q-mode   BINARY-LONG.      *> 1 greedy, 2 lazy, 3 possessive
01 q-is     BINARY-LONG.
01 q-end    BINARY-LONG.
01 num      BINARY-LONG.
01 ndig     BINARY-LONG.
01 q-pc     BINARY-LONG.
01 q-reg    BINARY-LONG.
01 q-reg2   BINARY-LONG.
01 q-chain  BINARY-LONG.
01 blk-n    BINARY-LONG.
01 blk.
   05 blk-i PIC X(16) OCCURS 32000 TIMES.
01 dist-tab.
   05 dist BINARY-LONG OCCURS 32001 TIMES.
01 fx-from  BINARY-LONG.
01 fx-len   BINARY-LONG.
01 fx-t     BINARY-LONG.
01 fx-d     BINARY-LONG.
*> names
01 name-h   BINARY-LONG.
01 name-l   BINARY-LONG.
01 name1    BINARY-LONG.      *> first name of this pattern
01 npend    BINARY-LONG.
01 pend OCCURS 100 TIMES.
   05 pd-h BINARY-LONG.
   05 pd-l BINARY-LONG.
*> classes
01 cls-n    BINARY-LONG.
01 cls-negv BINARY-LONG.
01 esc-kind BINARY-LONG.      *> 1 a character (cp), 2 items added
01 set-neg  BINARY-LONG.
01 set-esc  BINARY-LONG.      *> 1 when the member was \d, \p{..}, [:..:]
01 nr       BINARY-LONG.
01 rng OCCURS 16 TIMES.
   05 rg-lo BINARY-LONG.
   05 rg-hi BINARY-LONG.
01 it-k     BINARY-LONG.
01 it-l     BINARY-LONG.
01 it-h     BINARY-LONG.
01 in-flag  BINARY-LONG.
01 bm       PIC X(256).
01 pname    PIC X(8).
01 posix-nm PIC X(8).
01 prop-id  BINARY-LONG.
01 minus-one BINARY-LONG VALUE -1.
01 dummy    BINARY-LONG.
01 u8 PIC X(4).
01 u8n      BINARY-LONG.
*> first-byte analysis
01 todo BINARY-LONG OCCURS 400 TIMES.
01 ntodo    BINARY-LONG.
01 nseen    BINARY-LONG.
01 fb-ok    BINARY-LONG.
01 pc       BINARY-LONG.
*> messages
01 emsg     PIC X(160).
01 eoff     BINARY-LONG.
01 eo-ed    PIC Z(8)9.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==pat==.
01 fname PIC X(32).
01 slot  BINARY-LONG.
01 full-msg PIC X(400).
01 fm-p     BINARY-LONG.
PROCEDURE DIVISION USING pat fname slot full-msg fm-p.
    MOVE pat-h TO sh
    MOVE pat-i TO sl
    PERFORM VARYING slot FROM 1 BY 1 UNTIL slot > rx-npat
        IF pt-l(slot) = sl
            IF sl = 0
                GOBACK
            END-IF
            IF g-heap(pt-h(slot):sl) = g-heap(sh:sl)
                GOBACK
            END-IF
        END-IF
    END-PERFORM
    MOVE 0 TO slot
    *> a full cache is emptied whole
    IF rx-npat >= RX-MAXPAT OR rx-ninst > RX-MAXINST - 8000
       OR rx-ncls > RX-MAXCLS - 300 OR rx-nitem > RX-MAXITEM - 2000
       OR rx-nlit > RX-MAXLIT - 8000 OR rx-nname > RX-MAXNAME - 100
        MOVE 0 TO rx-npat rx-ninst rx-ncls rx-nitem rx-nlit rx-nname
    END-IF
    PERFORM DELIMITERS
    IF f-u = 1
        PERFORM CHECK-UTF8
    END-IF
    PERFORM COMPILE-BODY
    PERFORM FINISH
    GOBACK.

*> ---- "/body/flags" ------------------------------------------------------
DELIMITERS.
    INITIALIZE flags
    MOVE 0 TO f-u f-dend f-anch
    MOVE 1 TO p
    PERFORM UNTIL p > sl
        MOVE g-heap(sh + p - 1:1) TO bx
        IF bn = 32 OR (bn >= 9 AND bn <= 13)
            ADD 1 TO p
        ELSE
            EXIT PERFORM
        END-IF
    END-PERFORM
    IF p > sl
        MOVE "Empty regular expression" TO emsg
        PERFORM FAIL-PLAIN
    END-IF
    MOVE g-heap(sh + p - 1:1) TO bx
    MOVE bn TO dlm
    IF dlm = 0 OR dlm = 92 OR (dlm >= 48 AND dlm <= 57)
       OR (dlm >= 65 AND dlm <= 90) OR (dlm >= 97 AND dlm <= 122)
        MOVE "Delimiter must not be alphanumeric, backslash, or NUL" TO emsg
        PERFORM FAIL-PLAIN
    END-IF
    EVALUATE dlm
        WHEN 40 MOVE 41 TO edlm
        WHEN 91 MOVE 93 TO edlm
        WHEN 123 MOVE 125 TO edlm
        WHEN 60 MOVE 62 TO edlm
        WHEN OTHER MOVE dlm TO edlm
    END-EVALUATE
    COMPUTE bh = sh + p
    ADD 1 TO p
    MOVE 0 TO found lvl
    PERFORM UNTIL p > sl OR found = 1
        MOVE g-heap(sh + p - 1:1) TO bx
        EVALUATE TRUE
            WHEN bn = 92
                ADD 2 TO p
            WHEN bn = edlm AND lvl = 0
                MOVE 1 TO found
            WHEN bn = edlm AND dlm NOT = edlm
                SUBTRACT 1 FROM lvl
                ADD 1 TO p
            WHEN bn = dlm AND dlm NOT = edlm
                ADD 1 TO lvl
                ADD 1 TO p
            WHEN OTHER
                ADD 1 TO p
        END-EVALUATE
    END-PERFORM
    IF found = 0
        MOVE edlm TO bn
        MOVE SPACES TO emsg
        IF dlm = edlm
            STRING "No ending delimiter '" bx "' found" DELIMITED BY SIZE INTO emsg
        ELSE
            STRING "No ending matching delimiter '" bx "' found" DELIMITED BY SIZE INTO emsg
        END-IF
        PERFORM FAIL-PLAIN
    END-IF
    COMPUTE blen = sh + p - bh
    ADD 1 TO p
    SUBTRACT 1 FROM blen
    PERFORM UNTIL p > sl
        MOVE g-heap(sh + p - 1:1) TO bx
        EVALUATE bx
            WHEN "i" MOVE 1 TO f-i
            WHEN "m" MOVE 1 TO f-m
            WHEN "s" MOVE 1 TO f-s
            WHEN "x" MOVE 1 TO f-x
            WHEN "u" MOVE 1 TO f-u
            WHEN "U" MOVE 1 TO f-ungreedy
            WHEN "D" MOVE 1 TO f-dend
            WHEN "A" MOVE 1 TO f-anch
            WHEN "n" MOVE 1 TO f-n
            WHEN "S" CONTINUE
            WHEN "X" CONTINUE
            WHEN "J" CONTINUE
            WHEN " " CONTINUE
            WHEN x"0A" CONTINUE
            WHEN x"0D" CONTINUE
            WHEN "e"
                MOVE "The /e modifier is no longer supported, use preg_replace_callback instead" TO emsg
                PERFORM FAIL-PLAIN
            WHEN x"00"
                MOVE "NUL is not a valid modifier" TO emsg
                PERFORM FAIL-PLAIN
            WHEN OTHER
                MOVE SPACES TO emsg
                STRING "Unknown modifier '" bx "'" DELIMITED BY SIZE INTO emsg
                PERFORM FAIL-PLAIN
        END-EVALUATE
        ADD 1 TO p
    END-PERFORM.

CHECK-UTF8.
    MOVE 1 TO p
    PERFORM UNTIL p > blen
        MOVE p TO at-p
        PERFORM GETC
        IF cx >= 128
            PERFORM DECODE-U
            IF cp < 0
                MOVE "UTF-8 error: illegal byte" TO emsg
                COMPUTE eoff = at-p - 1
                PERFORM FAIL-COMPILE
            END-IF
        ELSE
            ADD 1 TO p
        END-IF
    END-PERFORM.

*> ---- reading ----------------------------------------------------------
GETC.
    IF p > blen
        MOVE -1 TO cx
    ELSE
        MOVE g-heap(bh + p - 1:1) TO bx
        MOVE bn TO cx
    END-IF.

*> the byte at pk, -1 past the end
PEEK.
    IF pk > blen
        MOVE -1 TO ch1
    ELSE
        MOVE g-heap(bh + pk - 1:1) TO bx
        MOVE bn TO ch1
    END-IF.

*> the UTF-8 character at p: cp (-1 when malformed), p moves past it
DECODE-U.
    PERFORM GETC
    ADD 1 TO p
    EVALUATE TRUE
        WHEN cx < 128 MOVE cx TO cp MOVE 0 TO n
        WHEN cx >= 194 AND cx <= 223 COMPUTE cp = cx - 192 MOVE 1 TO n
        WHEN cx >= 224 AND cx <= 239 COMPUTE cp = cx - 224 MOVE 2 TO n
        WHEN cx >= 240 AND cx <= 244 COMPUTE cp = cx - 240 MOVE 3 TO n
        WHEN OTHER MOVE -1 TO cp MOVE 0 TO n
    END-EVALUATE
    PERFORM n TIMES
        PERFORM GETC
        IF cx < 128 OR cx > 191
            MOVE -1 TO cp
            EXIT PERFORM
        END-IF
        COMPUTE cp = cp * 64 + cx - 128
        ADD 1 TO p
    END-PERFORM.

*> the character at p in the pattern's mode: cp
NEXT-CHAR.
    IF f-u = 1
        PERFORM DECODE-U
    ELSE
        PERFORM GETC
        MOVE cx TO cp
        ADD 1 TO p
    END-IF.

*> in x mode, pass over white space and # comments
SKIP-X.
    IF f-x = 1
        PERFORM UNTIL p > blen
            PERFORM GETC
            EVALUATE TRUE
                WHEN cx = 32 OR (cx >= 9 AND cx <= 13)
                    ADD 1 TO p
                WHEN cx = 35
                    PERFORM UNTIL p > blen
                        PERFORM GETC
                        ADD 1 TO p
                        IF cx = 10 EXIT PERFORM END-IF
                    END-PERFORM
                WHEN OTHER
                    EXIT PERFORM
            END-EVALUATE
        END-PERFORM
    END-IF.

*> ---- emitting ---------------------------------------------------------
EMIT-OP.
    IF rx-ninst >= RX-MAXINST - 2
        PERFORM FAIL-LARGE
    END-IF
    ADD 1 TO rx-ninst
    MOVE op-v TO rx-op(rx-ninst)
    MOVE a-v TO rx-a(rx-ninst)
    MOVE b-v TO rx-b(rx-ninst)
    MOVE c-v TO rx-c(rx-ninst).

EMIT0.
    MOVE 0 TO a-v b-v c-v
    PERFORM EMIT-OP.

*> make room for one instruction at q-pc
INSERT-AT.
    IF rx-ninst >= RX-MAXINST - 2
        PERFORM FAIL-LARGE
    END-IF
    PERFORM VARYING i FROM rx-ninst BY -1 UNTIL i < q-pc
        MOVE rx-inst(i) TO rx-inst(i + 1)
    END-PERFORM
    ADD 1 TO rx-ninst
    MOVE op-v TO rx-op(q-pc)
    MOVE a-v TO rx-a(q-pc)
    MOVE b-v TO rx-b(q-pc)
    MOVE c-v TO rx-c(q-pc).

PASTE.
    IF rx-ninst + blk-n >= RX-MAXINST - 8
        PERFORM FAIL-LARGE
    END-IF
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > blk-n
        MOVE blk-i(i) TO rx-inst(rx-ninst + i)
    END-PERFORM
    ADD blk-n TO rx-ninst.

NEW-REG.
    ADD 1 TO nreg
    IF nreg >= RX-MAXREG
        PERFORM FAIL-LARGE
    END-IF.

*> ---- the body -----------------------------------------------------------
COMPILE-BODY.
    MOVE 1 TO p depth
    MOVE 0 TO ncap nreg npend atom-ok merge-ok
    COMPUTE name1 = rx-nname + 1
    INITIALIZE grp(1)
    MOVE G-TOP TO g-type(1)
    COMPUTE g-start(1) = rx-ninst + 1
    MOVE g-start(1) TO g-alt(1)
    PERFORM UNTIL p > blen
        PERFORM SKIP-X
        IF p > blen EXIT PERFORM END-IF
        PERFORM GETC
        EVALUATE cx
            WHEN 94        *> ^
                ADD 1 TO p
                IF f-m = 1 MOVE RX-OP-MBOL TO op-v ELSE MOVE RX-OP-BOL TO op-v END-IF
                PERFORM EMIT-ANCHOR
            WHEN 36        *> $
                ADD 1 TO p
                EVALUATE TRUE
                    WHEN f-m = 1 MOVE RX-OP-MEOL TO op-v
                    WHEN f-dend = 1 MOVE RX-OP-EOS TO op-v
                    WHEN OTHER MOVE RX-OP-EOL TO op-v
                END-EVALUATE
                PERFORM EMIT-ANCHOR
            WHEN 46        *> .
                ADD 1 TO p
                IF f-s = 1 MOVE RX-OP-ALLANY TO op-v ELSE MOVE RX-OP-ANY TO op-v END-IF
                PERFORM EMIT0
                PERFORM SET-ATOM
            WHEN 91        *> [
                PERFORM PARSE-CLASS
            WHEN 40        *> (
                PERFORM OPEN-GROUP
            WHEN 41        *> )
                PERFORM CLOSE-GROUP
            WHEN 124       *> |
                PERFORM ALTERNATIVE
            WHEN 42        *> *
                MOVE 0 TO q-min
                MOVE -1 TO q-max
                ADD 1 TO p
                PERFORM QUANTIFY
            WHEN 43        *> +
                MOVE 1 TO q-min
                MOVE -1 TO q-max
                ADD 1 TO p
                PERFORM QUANTIFY
            WHEN 63        *> ?
                MOVE 0 TO q-min
                MOVE 1 TO q-max
                ADD 1 TO p
                PERFORM QUANTIFY
            WHEN 123       *> {
                PERFORM SCAN-BRACE
                IF q-is = 1
                    MOVE q-end TO p
                    PERFORM CHECK-BRACE
                    PERFORM QUANTIFY
                ELSE
                    ADD 1 TO p
                    MOVE 123 TO cp
                    PERFORM LITERAL
                END-IF
            WHEN 92        *> \
                PERFORM PARSE-ESCAPE
            WHEN OTHER
                PERFORM NEXT-CHAR
                PERFORM LITERAL
        END-EVALUATE
    END-PERFORM
    IF depth > 1
        MOVE "missing closing parenthesis" TO emsg
        MOVE blen TO eoff
        PERFORM FAIL-COMPILE
    END-IF
    PERFORM PATCH-CHAIN
    MOVE RX-OP-MATCH TO op-v
    PERFORM EMIT0.

EMIT-ANCHOR.
    PERFORM EMIT0
    MOVE 0 TO atom-ok merge-ok.

*> the instruction just emitted is an atom
SET-ATOM.
    MOVE rx-ninst TO atom-s
    MOVE 1 TO atom-ok
    MOVE 0 TO merge-ok.

*> is there a quantifier at p? sets q-is
SCAN-QUANT.
    MOVE p TO at-p
    PERFORM SKIP-X
    PERFORM GETC
    MOVE 0 TO q-is
    IF cx = 42 OR cx = 43 OR cx = 63
        MOVE 1 TO q-is
    END-IF
    IF cx = 123
        PERFORM SCAN-BRACE
    END-IF
    MOVE at-p TO p.

*> {n} {n,} {n,m} at p: q-is, q-min, q-max and q-end (just past "}")
SCAN-BRACE.
    MOVE 0 TO q-is
    COMPUTE pk = p + 1
    PERFORM SCAN-NUM
    IF ndig > 0
        MOVE num TO q-min q-max
        PERFORM PEEK
        IF ch1 = 44
            ADD 1 TO pk
            PERFORM SCAN-NUM
            IF ndig = 0
                MOVE -1 TO q-max
            ELSE
                MOVE num TO q-max
            END-IF
        END-IF
        PERFORM PEEK
        IF ch1 = 125
            MOVE 1 TO q-is
            COMPUTE q-end = pk + 1
        END-IF
    END-IF.

SCAN-NUM.
    MOVE 0 TO num ndig
    PERFORM UNTIL pk > blen
        PERFORM PEEK
        IF ch1 < 48 OR ch1 > 57 EXIT PERFORM END-IF
        IF num < 100000
            COMPUTE num = num * 10 + ch1 - 48
        END-IF
        ADD 1 TO ndig
        ADD 1 TO pk
    END-PERFORM.

CHECK-BRACE.
    IF q-min > 65535 OR q-max > 65535
        MOVE "number too big in {} quantifier" TO emsg
        COMPUTE eoff = p - 2
        PERFORM FAIL-COMPILE
    END-IF
    IF q-max >= 0 AND q-max < q-min
        MOVE "numbers out of order in {} quantifier" TO emsg
        COMPUTE eoff = p - 2
        PERFORM FAIL-COMPILE
    END-IF.

*> ---- literals -------------------------------------------------------------
LITERAL.
    PERFORM SCAN-QUANT
    MOVE cp TO cp2
    IF f-i = 1
        IF f-u = 1
            CALL "pcre_fold" USING cp cp2
        ELSE
            IF cp >= 65 AND cp <= 90 COMPUTE cp2 = cp + 32 END-IF
            IF cp >= 97 AND cp <= 122 COMPUTE cp2 = cp - 32 END-IF
        END-IF
    END-IF
    EVALUATE TRUE
        *> a letter with two cases, both single bytes
        WHEN cp2 NOT = cp AND cp < 128 AND cp2 < 128
             AND NOT (f-u = 1 AND (cp = 75 OR cp = 107 OR cp = 83 OR cp = 115))
            MOVE RX-OP-CHARI TO op-v
            MOVE cp TO a-v
            MOVE cp2 TO b-v
            MOVE 0 TO c-v
            PERFORM EMIT-OP
            PERFORM SET-ATOM
        *> other cases, or a multi-byte character to be repeated: a class
        WHEN cp2 NOT = cp OR (f-u = 1 AND cp >= 128 AND q-is = 1)
            PERFORM NEW-CLASS
            MOVE 1 TO it-k
            MOVE cp TO it-l it-h
            PERFORM ADD-ITEM
            PERFORM END-CLASS
        WHEN f-u = 1 AND cp >= 128
            PERFORM ENCODE
            PERFORM APPEND-LIT
        WHEN OTHER
            MOVE 1 TO u8n
            MOVE cp TO bn
            MOVE bx TO u8(1:1)
            PERFORM APPEND-LIT
    END-EVALUATE.

ENCODE.
    EVALUATE TRUE
        WHEN cp < 2048
            MOVE 2 TO u8n
            COMPUTE bn = 192 + cp / 64
            MOVE bx TO u8(1:1)
            COMPUTE bn = 128 + FUNCTION MOD(cp, 64)
            MOVE bx TO u8(2:1)
        WHEN cp < 65536
            MOVE 3 TO u8n
            COMPUTE bn = 224 + cp / 4096
            MOVE bx TO u8(1:1)
            COMPUTE bn = 128 + FUNCTION MOD(cp / 64, 64)
            MOVE bx TO u8(2:1)
            COMPUTE bn = 128 + FUNCTION MOD(cp, 64)
            MOVE bx TO u8(3:1)
        WHEN OTHER
            MOVE 4 TO u8n
            COMPUTE bn = 240 + cp / 262144
            MOVE bx TO u8(1:1)
            COMPUTE bn = 128 + FUNCTION MOD(cp / 4096, 64)
            MOVE bx TO u8(2:1)
            COMPUTE bn = 128 + FUNCTION MOD(cp / 64, 64)
            MOVE bx TO u8(3:1)
            COMPUTE bn = 128 + FUNCTION MOD(cp, 64)
            MOVE bx TO u8(4:1)
    END-EVALUATE.

*> the u8n bytes of one literal character: join it to the literal before,
*> unless a quantifier follows it (which applies to this character alone)
APPEND-LIT.
    IF rx-nlit + u8n + 2 > RX-MAXLIT
        PERFORM FAIL-LARGE
    END-IF
    IF merge-ok = 1 AND q-is = 0
        IF rx-op(rx-ninst) = RX-OP-CHAR
            ADD 1 TO rx-nlit
            MOVE rx-a(rx-ninst) TO bn
            MOVE bx TO rx-lit(rx-nlit:1)
            MOVE RX-OP-STR TO rx-op(rx-ninst)
            MOVE rx-nlit TO rx-a(rx-ninst)
            MOVE 1 TO rx-b(rx-ninst)
        END-IF
        IF rx-op(rx-ninst) = RX-OP-STR
           AND rx-a(rx-ninst) + rx-b(rx-ninst) - 1 = rx-nlit
            MOVE u8(1:u8n) TO rx-lit(rx-nlit + 1:u8n)
            ADD u8n TO rx-nlit
            ADD u8n TO rx-b(rx-ninst)
            MOVE 0 TO atom-ok
            EXIT PARAGRAPH
        END-IF
    END-IF
    IF u8n = 1
        MOVE RX-OP-CHAR TO op-v
        MOVE u8(1:1) TO bx
        MOVE bn TO a-v
        MOVE 0 TO b-v c-v
    ELSE
        MOVE RX-OP-STR TO op-v
        COMPUTE a-v = rx-nlit + 1
        MOVE u8n TO b-v
        MOVE 0 TO c-v
        MOVE u8(1:u8n) TO rx-lit(rx-nlit + 1:u8n)
        ADD u8n TO rx-nlit
    END-IF
    PERFORM EMIT-OP
    PERFORM SET-ATOM
    IF q-is = 0 MOVE 1 TO merge-ok END-IF.

*> ---- escapes -------------------------------------------------------------
PARSE-ESCAPE.
    ADD 1 TO p
    PERFORM GETC
    IF cx < 0
        MOVE "\ at end of pattern" TO emsg
        MOVE blen TO eoff
        PERFORM FAIL-COMPILE
    END-IF
    MOVE cx TO bn
    EVALUATE bx
        WHEN "d" WHEN "D" WHEN "w" WHEN "W" WHEN "s" WHEN "S"
        WHEN "h" WHEN "H" WHEN "v" WHEN "V"
            PERFORM NEW-CLASS
            PERFORM SHORTHAND
            ADD 1 TO p
            PERFORM END-CLASS
        WHEN "p" WHEN "P"
            PERFORM NEW-CLASS
            PERFORM UPROPERTY
            PERFORM END-CLASS
        WHEN "b"
            ADD 1 TO p
            MOVE RX-OP-WORDB TO op-v
            PERFORM EMIT-WORDB
        WHEN "B"
            ADD 1 TO p
            MOVE RX-OP-NWORDB TO op-v
            PERFORM EMIT-WORDB
        WHEN "A" ADD 1 TO p MOVE RX-OP-BOL TO op-v PERFORM EMIT-ANCHOR
        WHEN "z" ADD 1 TO p MOVE RX-OP-EOS TO op-v PERFORM EMIT-ANCHOR
        WHEN "Z" ADD 1 TO p MOVE RX-OP-EOL TO op-v PERFORM EMIT-ANCHOR
        WHEN "G" ADD 1 TO p MOVE RX-OP-GSTART TO op-v PERFORM EMIT-ANCHOR
        WHEN "K" ADD 1 TO p MOVE RX-OP-SETSTART TO op-v PERFORM EMIT-ANCHOR
        WHEN "R"
            ADD 1 TO p
            MOVE RX-OP-ANYNL TO op-v
            PERFORM EMIT0
            PERFORM SET-ATOM
        WHEN "N"
            ADD 1 TO p
            MOVE RX-OP-ANY TO op-v
            PERFORM EMIT0
            PERFORM SET-ATOM
        WHEN "Q"
            ADD 1 TO p
            PERFORM UNTIL p > blen
                PERFORM GETC
                MOVE p TO pk
                ADD 1 TO pk
                PERFORM PEEK
                IF cx = 92 AND ch1 = 69
                    ADD 2 TO p
                    EXIT PERFORM
                END-IF
                PERFORM NEXT-CHAR
                PERFORM LITERAL
            END-PERFORM
        WHEN "E"
            ADD 1 TO p
        WHEN "1" WHEN "2" WHEN "3" WHEN "4" WHEN "5" WHEN "6" WHEN "7" WHEN "8" WHEN "9"
            MOVE p TO pk
            PERFORM SCAN-NUM
            IF num >= 10 AND num > ncap AND cx < 56
                PERFORM CHAR-ESCAPE
                PERFORM LITERAL
            ELSE
                MOVE pk TO p
                MOVE num TO a-v
                PERFORM EMIT-BACKREF
            END-IF
        WHEN "g"
            PERFORM G-REFERENCE
        WHEN "k"
            ADD 1 TO p
            PERFORM GETC
            IF cx NOT = 60 AND cx NOT = 39 AND cx NOT = 123
                MOVE "\k is not followed by a braced, angle-bracketed, or quoted name" TO emsg
                COMPUTE eoff = p - 1
                PERFORM FAIL-COMPILE
            END-IF
            ADD 1 TO p
            PERFORM READ-NAME
            ADD 1 TO p
            PERFORM NAME-REF
            PERFORM EMIT-BACKREF
        WHEN OTHER
            PERFORM CHAR-ESCAPE
            PERFORM LITERAL
    END-EVALUATE.

EMIT-WORDB.
    MOVE f-u TO a-v
    MOVE 0 TO b-v c-v
    PERFORM EMIT-OP
    MOVE 0 TO atom-ok merge-ok.

*> \g1 \g-1 \g{1} \g{name}
G-REFERENCE.
    ADD 1 TO p
    PERFORM GETC
    MOVE 0 TO w
    IF cx = 123 OR cx = 60 OR cx = 39
        MOVE 1 TO w
        ADD 1 TO p
        PERFORM GETC
    END-IF
    IF cx = 45 OR cx = 43 OR (cx >= 48 AND cx <= 57)
        MOVE 1 TO k
        IF cx = 45 MOVE -1 TO k ADD 1 TO p END-IF
        IF cx = 43 ADD 1 TO p END-IF
        MOVE p TO pk
        PERFORM SCAN-NUM
        MOVE pk TO p
        IF k < 0 COMPUTE num = ncap + 1 - num END-IF
        IF num <= 0
            MOVE "reference to non-existent subpattern" TO emsg
            COMPUTE eoff = p - 1 + w
            PERFORM FAIL-COMPILE
        END-IF
        IF w = 1 ADD 1 TO p END-IF
        MOVE num TO a-v
    ELSE
        PERFORM READ-NAME
        ADD 1 TO p
        PERFORM NAME-REF
    END-IF
    PERFORM EMIT-BACKREF.

*> a-v = group number (negative: a name still to be found)
EMIT-BACKREF.
    MOVE RX-OP-BACKREF TO op-v
    MOVE f-i TO b-v
    IF a-v < 0
        COMPUTE j = 0 - a-v
        COMPUTE c-v = pd-h(j) - bh
    ELSE
        COMPUTE c-v = p - 2
    END-IF
    PERFORM EMIT-OP
    PERFORM SET-ATOM.

*> an escape at p (after the "\") that stands for one character: cp
CHAR-ESCAPE.
    PERFORM GETC
    MOVE cx TO bn
    EVALUATE TRUE
        WHEN bx = "n" MOVE 10 TO cp ADD 1 TO p
        WHEN bx = "t" MOVE 9 TO cp ADD 1 TO p
        WHEN bx = "r" MOVE 13 TO cp ADD 1 TO p
        WHEN bx = "f" MOVE 12 TO cp ADD 1 TO p
        WHEN bx = "e" MOVE 27 TO cp ADD 1 TO p
        WHEN bx = "a" MOVE 7 TO cp ADD 1 TO p
        WHEN cx >= 48 AND cx <= 55
            MOVE 0 TO cp
            PERFORM 3 TIMES
                PERFORM GETC
                IF cx < 48 OR cx > 55 EXIT PERFORM END-IF
                COMPUTE cp = cp * 8 + cx - 48
                ADD 1 TO p
            END-PERFORM
            IF f-u = 0 AND cp > 255 COMPUTE cp = FUNCTION MOD(cp, 256) END-IF
        WHEN bx = "x"
            PERFORM HEX-ESCAPE
        WHEN bx = "c"
            ADD 1 TO p
            PERFORM GETC
            IF cx < 32 OR cx > 126
                MOVE "\c at end of pattern" TO emsg
                MOVE blen TO eoff
                PERFORM FAIL-COMPILE
            END-IF
            IF cx >= 97 AND cx <= 122 SUBTRACT 32 FROM cx END-IF
            IF cx >= 64 COMPUTE cp = cx - 64 ELSE COMPUTE cp = cx + 64 END-IF
            ADD 1 TO p
        WHEN (cx >= 65 AND cx <= 90) OR (cx >= 97 AND cx <= 122) OR cx = 56 OR cx = 57
            MOVE "unrecognized character follows \" TO emsg
            COMPUTE eoff = p - 1
            PERFORM FAIL-COMPILE
        WHEN OTHER
            PERFORM NEXT-CHAR
    END-EVALUATE.

HEX-ESCAPE.
    ADD 1 TO p
    PERFORM GETC
    MOVE 0 TO cp w
    IF cx = 123
        MOVE 1 TO w
        ADD 1 TO p
    END-IF
    MOVE 0 TO ndig
    PERFORM UNTIL p > blen OR (w = 0 AND ndig = 2)
        PERFORM GETC
        EVALUATE TRUE
            WHEN cx >= 48 AND cx <= 57 COMPUTE num = cx - 48
            WHEN cx >= 65 AND cx <= 70 COMPUTE num = cx - 55
            WHEN cx >= 97 AND cx <= 102 COMPUTE num = cx - 87
            WHEN OTHER EXIT PERFORM
        END-EVALUATE
        IF cp < 1200000 COMPUTE cp = cp * 16 + num END-IF
        ADD 1 TO ndig
        ADD 1 TO p
    END-PERFORM
    IF w = 1
        PERFORM GETC
        IF cx NOT = 125
            MOVE "non-hex character in \x{} (closing brace missing?)" TO emsg
            COMPUTE eoff = p - 1
            PERFORM FAIL-COMPILE
        END-IF
        ADD 1 TO p
    END-IF
    IF cp > 1114111 OR (f-u = 0 AND cp > 255)
        MOVE "character code point value in \x{} or \o{} is too large" TO emsg
        COMPUTE eoff = p - 2
        PERFORM FAIL-COMPILE
    END-IF.

*> ---- classes -------------------------------------------------------------
NEW-CLASS.
    IF rx-ncls >= RX-MAXCLS
        PERFORM FAIL-LARGE
    END-IF
    ADD 1 TO rx-ncls
    MOVE rx-ncls TO cls-n
    COMPUTE cls-first(cls-n) = rx-nitem + 1
    MOVE 0 TO cls-cnt(cls-n) cls-negv
    MOVE f-i TO cls-icase(cls-n).

ADD-ITEM.
    IF rx-nitem >= RX-MAXITEM
        PERFORM FAIL-LARGE
    END-IF
    ADD 1 TO rx-nitem
    MOVE it-k TO it-kind(rx-nitem)
    MOVE it-l TO it-lo(rx-nitem)
    MOVE it-h TO it-hi(rx-nitem)
    ADD 1 TO cls-cnt(cls-n).

*> work out the 256 bytes / code points and emit the instruction
END-CLASS.
    MOVE cls-negv TO cls-neg(cls-n)
    PERFORM VARYING cp FROM 0 BY 1 UNTIL cp > 255
        CALL "pcre_clstest" USING cls-n cp f-u in-flag
        IF in-flag = 1
            MOVE "1" TO cls-map(cls-n)(cp + 1:1)
        ELSE
            MOVE "0" TO cls-map(cls-n)(cp + 1:1)
        END-IF
    END-PERFORM
    IF f-u = 1 MOVE RX-OP-USET TO op-v ELSE MOVE RX-OP-SET TO op-v END-IF
    MOVE cls-n TO a-v
    MOVE 0 TO b-v c-v
    PERFORM EMIT-OP
    PERFORM SET-ATOM.

*> add the ranges rng(1..nr) (sorted), or everything else when set-neg
ADD-RANGES.
    MOVE 1 TO it-k
    IF set-neg = 0
        PERFORM VARYING j FROM 1 BY 1 UNTIL j > nr
            MOVE rg-lo(j) TO it-l
            MOVE rg-hi(j) TO it-h
            PERFORM ADD-ITEM
        END-PERFORM
    ELSE
        MOVE 0 TO it-l
        PERFORM VARYING j FROM 1 BY 1 UNTIL j > nr
            IF rg-lo(j) > it-l
                COMPUTE it-h = rg-lo(j) - 1
                PERFORM ADD-ITEM
            END-IF
            COMPUTE it-l = rg-hi(j) + 1
        END-PERFORM
        MOVE 1114111 TO it-h
        PERFORM ADD-ITEM
    END-IF.

*> \d \w \s \h \v (and their negations) named by the letter in bx
SHORTHAND.
    MOVE 0 TO set-neg
    IF bx >= "A" AND bx <= "Z"
        MOVE 1 TO set-neg
        MOVE FUNCTION LOWER-CASE(bx) TO bx
    END-IF
    EVALUATE bx
        WHEN "d" MOVE "digit" TO posix-nm
        WHEN "w" MOVE "word" TO posix-nm
        WHEN "s" MOVE "space" TO posix-nm
        WHEN "h" MOVE "h" TO posix-nm
        WHEN "v" MOVE "v" TO posix-nm
    END-EVALUATE
    PERFORM NAMED-SET.

PUSH-RANGE.
    ADD 1 TO nr
    MOVE it-l TO rg-lo(nr)
    MOVE it-h TO rg-hi(nr).

*> the set posix-nm, negated when set-neg = 1
NAMED-SET.
    MOVE 0 TO nr prop-id
    IF f-u = 1
        EVALUATE posix-nm
            WHEN "digit" MOVE 13 TO prop-id
            WHEN "alpha" MOVE 1 TO prop-id
            WHEN "alnum" MOVE 39 TO prop-id
            WHEN "upper" MOVE 2 TO prop-id
            WHEN "lower" MOVE 3 TO prop-id
            WHEN "graph" MOVE 44 TO prop-id
            WHEN "print" MOVE 45 TO prop-id
            WHEN "punct"
                MOVE 43 TO prop-id
                IF set-neg = 0
                    MOVE 1 TO it-k
                    MOVE 36 TO it-l it-h
                    PERFORM ADD-ITEM
                    MOVE 43 TO it-l it-h
                    PERFORM ADD-ITEM
                    MOVE 60 TO it-l
                    MOVE 62 TO it-h
                    PERFORM ADD-ITEM
                    MOVE 94 TO it-l it-h
                    PERFORM ADD-ITEM
                    MOVE 96 TO it-l it-h
                    PERFORM ADD-ITEM
                    MOVE 124 TO it-l it-h
                    PERFORM ADD-ITEM
                    MOVE 126 TO it-l it-h
                    PERFORM ADD-ITEM
                END-IF
            WHEN "word"
                IF set-neg = 1
                    MOVE 4 TO it-k
                    MOVE 0 TO it-l it-h
                    PERFORM ADD-ITEM
                ELSE
                    MOVE 2 TO it-k
                    MOVE 40 TO it-l
                    PERFORM ADD-ITEM
                    MOVE 1 TO it-k
                    MOVE 95 TO it-l it-h
                    PERFORM ADD-ITEM
                END-IF
                EXIT PARAGRAPH
            WHEN "space"
                IF set-neg = 1
                    MOVE 5 TO it-k
                    MOVE 0 TO it-l it-h
                    PERFORM ADD-ITEM
                ELSE
                    MOVE 2 TO it-k
                    MOVE 41 TO it-l
                    PERFORM ADD-ITEM
                    MOVE 1 TO it-k
                    MOVE 9 TO it-l
                    MOVE 13 TO it-h
                    PERFORM ADD-ITEM
                    MOVE 133 TO it-l it-h
                    PERFORM ADD-ITEM
                END-IF
                EXIT PARAGRAPH
        END-EVALUATE
        IF prop-id > 0
            IF set-neg = 1 MOVE 3 TO it-k ELSE MOVE 2 TO it-k END-IF
            MOVE prop-id TO it-l
            MOVE 0 TO it-h
            PERFORM ADD-ITEM
            EXIT PARAGRAPH
        END-IF
    END-IF
    EVALUATE posix-nm
        WHEN "digit"
            MOVE 48 TO it-l MOVE 57 TO it-h PERFORM PUSH-RANGE
        WHEN "alpha"
            MOVE 65 TO it-l MOVE 90 TO it-h PERFORM PUSH-RANGE
            MOVE 97 TO it-l MOVE 122 TO it-h PERFORM PUSH-RANGE
        WHEN "alnum"
            MOVE 48 TO it-l MOVE 57 TO it-h PERFORM PUSH-RANGE
            MOVE 65 TO it-l MOVE 90 TO it-h PERFORM PUSH-RANGE
            MOVE 97 TO it-l MOVE 122 TO it-h PERFORM PUSH-RANGE
        WHEN "upper"
            MOVE 65 TO it-l MOVE 90 TO it-h PERFORM PUSH-RANGE
        WHEN "lower"
            MOVE 97 TO it-l MOVE 122 TO it-h PERFORM PUSH-RANGE
        WHEN "word"
            MOVE 48 TO it-l MOVE 57 TO it-h PERFORM PUSH-RANGE
            MOVE 65 TO it-l MOVE 90 TO it-h PERFORM PUSH-RANGE
            MOVE 95 TO it-l it-h PERFORM PUSH-RANGE
            MOVE 97 TO it-l MOVE 122 TO it-h PERFORM PUSH-RANGE
        WHEN "space"
            MOVE 9 TO it-l MOVE 13 TO it-h PERFORM PUSH-RANGE
            MOVE 32 TO it-l it-h PERFORM PUSH-RANGE
        WHEN "blank"
            MOVE 9 TO it-l it-h PERFORM PUSH-RANGE
            MOVE 32 TO it-l it-h PERFORM PUSH-RANGE
        WHEN "h"
            MOVE 9 TO it-l it-h PERFORM PUSH-RANGE
            MOVE 32 TO it-l it-h PERFORM PUSH-RANGE
            MOVE 160 TO it-l it-h PERFORM PUSH-RANGE
            IF f-u = 1
                MOVE 5760 TO it-l it-h PERFORM PUSH-RANGE
                MOVE 6158 TO it-l it-h PERFORM PUSH-RANGE
                MOVE 8192 TO it-l MOVE 8202 TO it-h PERFORM PUSH-RANGE
                MOVE 8239 TO it-l it-h PERFORM PUSH-RANGE
                MOVE 8287 TO it-l it-h PERFORM PUSH-RANGE
                MOVE 12288 TO it-l it-h PERFORM PUSH-RANGE
            END-IF
        WHEN "v"
            MOVE 10 TO it-l MOVE 13 TO it-h PERFORM PUSH-RANGE
            MOVE 133 TO it-l it-h PERFORM PUSH-RANGE
            IF f-u = 1
                MOVE 8232 TO it-l MOVE 8233 TO it-h PERFORM PUSH-RANGE
            END-IF
        WHEN "xdigit"
            MOVE 48 TO it-l MOVE 57 TO it-h PERFORM PUSH-RANGE
            MOVE 65 TO it-l MOVE 70 TO it-h PERFORM PUSH-RANGE
            MOVE 97 TO it-l MOVE 102 TO it-h PERFORM PUSH-RANGE
        WHEN "cntrl"
            MOVE 0 TO it-l MOVE 31 TO it-h PERFORM PUSH-RANGE
            MOVE 127 TO it-l it-h PERFORM PUSH-RANGE
        WHEN "ascii"
            MOVE 0 TO it-l MOVE 127 TO it-h PERFORM PUSH-RANGE
        WHEN "graph"
            MOVE 33 TO it-l MOVE 126 TO it-h PERFORM PUSH-RANGE
        WHEN "print"
            MOVE 32 TO it-l MOVE 126 TO it-h PERFORM PUSH-RANGE
        WHEN "punct"
            MOVE 33 TO it-l MOVE 47 TO it-h PERFORM PUSH-RANGE
            MOVE 58 TO it-l MOVE 64 TO it-h PERFORM PUSH-RANGE
            MOVE 91 TO it-l MOVE 96 TO it-h PERFORM PUSH-RANGE
            MOVE 123 TO it-l MOVE 126 TO it-h PERFORM PUSH-RANGE
        WHEN OTHER
            MOVE "unknown POSIX class name" TO emsg
            PERFORM FAIL-COMPILE
    END-EVALUATE
    PERFORM ADD-RANGES.

*> \p{..} \P{..} \pL with p on the letter
UPROPERTY.
    MOVE 0 TO set-neg
    IF bx = "P" MOVE 1 TO set-neg END-IF
    ADD 1 TO p
    PERFORM GETC
    MOVE SPACES TO pname
    MOVE 0 TO n
    IF cx = 123
        ADD 1 TO p
        PERFORM GETC
        IF cx = 94
            COMPUTE set-neg = 1 - set-neg
            ADD 1 TO p
        END-IF
        PERFORM UNTIL p > blen
            PERFORM GETC
            ADD 1 TO p
            IF cx = 125 EXIT PERFORM END-IF
            IF n < 8
                ADD 1 TO n
                MOVE cx TO bn
                MOVE bx TO pname(n:1)
            END-IF
        END-PERFORM
    ELSE
        IF cx >= 0
            MOVE cx TO bn
            MOVE bx TO pname(1:1)
            ADD 1 TO p
        END-IF
    END-IF
    MOVE 0 TO prop-id
    CALL "pcre_uprop" USING minus-one prop-id dummy pname
    IF prop-id = 0
        MOVE "unknown property after \P or \p" TO emsg
        COMPUTE eoff = p - 1
        PERFORM FAIL-COMPILE
    END-IF
    IF set-neg = 1 MOVE 3 TO it-k ELSE MOVE 2 TO it-k END-IF
    MOVE prop-id TO it-l
    MOVE 0 TO it-h
    PERFORM ADD-ITEM.

PARSE-CLASS.
    ADD 1 TO p
    PERFORM NEW-CLASS
    PERFORM GETC
    IF cx = 94
        MOVE 1 TO cls-negv
        ADD 1 TO p
    END-IF
    MOVE 1 TO found
    PERFORM UNTIL p > blen
        PERFORM GETC
        IF cx = 93 AND found = 0
            EXIT PERFORM
        END-IF
        MOVE 0 TO found
        PERFORM CLASS-MEMBER
        IF esc-kind = 1
            PERFORM CLASS-RANGE
        ELSE
            *> a set cannot begin a range
            PERFORM GETC
            MOVE p TO pk
            ADD 1 TO pk
            PERFORM PEEK
            IF cx = 45 AND ch1 NOT = 93 AND ch1 >= 0 AND set-esc = 1
                MOVE "invalid range in character class" TO emsg
                COMPUTE eoff = p - 1
                PERFORM FAIL-COMPILE
            END-IF
        END-IF
    END-PERFORM
    PERFORM GETC
    IF cx NOT = 93
        MOVE "missing terminating ] for character class" TO emsg
        MOVE blen TO eoff
        PERFORM FAIL-COMPILE
    END-IF
    ADD 1 TO p
    PERFORM END-CLASS.

*> a character was read: does a "-x" make it a range?
CLASS-RANGE.
    MOVE cp TO lvl cp2
    PERFORM GETC
    MOVE p TO pk
    ADD 1 TO pk
    PERFORM PEEK
    IF cx = 45 AND ch1 NOT = 93 AND ch1 >= 0
        ADD 1 TO p
        PERFORM CLASS-MEMBER
        IF esc-kind NOT = 1
            MOVE "invalid range in character class" TO emsg
            COMPUTE eoff = p - 1
            PERFORM FAIL-COMPILE
        END-IF
        MOVE cp TO cp2
        IF cp2 < lvl
            MOVE "range out of order in character class" TO emsg
            COMPUTE eoff = p - 2
            PERFORM FAIL-COMPILE
        END-IF
    END-IF
    MOVE 1 TO it-k
    MOVE lvl TO it-l
    MOVE cp2 TO it-h
    PERFORM ADD-ITEM.

*> one member of a class at p: a character (esc-kind 1, cp) or a set (2)
CLASS-MEMBER.
    MOVE 1 TO esc-kind
    MOVE 0 TO set-esc
    PERFORM GETC
    MOVE p TO pk
    ADD 1 TO pk
    PERFORM PEEK
    EVALUATE TRUE
        WHEN cx = 91 AND ch1 = 58
            PERFORM POSIX-CLASS
        WHEN cx = 92
            ADD 1 TO p
            PERFORM GETC
            IF cx < 0
                MOVE "missing terminating ] for character class" TO emsg
                MOVE blen TO eoff
                PERFORM FAIL-COMPILE
            END-IF
            MOVE cx TO bn
            EVALUATE bx
                WHEN "d" WHEN "D" WHEN "w" WHEN "W" WHEN "s" WHEN "S"
                WHEN "h" WHEN "H" WHEN "v" WHEN "V"
                    PERFORM SHORTHAND
                    ADD 1 TO p
                    MOVE 2 TO esc-kind
                    MOVE 1 TO set-esc
                WHEN "p" WHEN "P"
                    PERFORM UPROPERTY
                    MOVE 2 TO esc-kind
                    MOVE 1 TO set-esc
                WHEN "b"
                    MOVE 8 TO cp
                    ADD 1 TO p
                WHEN "E"
                    ADD 1 TO p
                    MOVE 2 TO esc-kind
                WHEN "Q"
                    ADD 1 TO p
                    PERFORM UNTIL p > blen
                        PERFORM GETC
                        MOVE p TO pk
                        ADD 1 TO pk
                        PERFORM PEEK
                        IF cx = 92 AND ch1 = 69
                            ADD 2 TO p
                            EXIT PERFORM
                        END-IF
                        PERFORM NEXT-CHAR
                        MOVE 1 TO it-k
                        MOVE cp TO it-l it-h
                        PERFORM ADD-ITEM
                    END-PERFORM
                    MOVE 2 TO esc-kind
                WHEN "B" WHEN "R" WHEN "X" WHEN "N"
                    MOVE "escape sequence is invalid in character class" TO emsg
                    COMPUTE eoff = p - 1
                    PERFORM FAIL-COMPILE
                WHEN OTHER
                    PERFORM CHAR-ESCAPE
            END-EVALUATE
        WHEN OTHER
            PERFORM NEXT-CHAR
    END-EVALUATE.

*> [:name:] at p; a "[:" with no ":]" is just a "["
POSIX-CLASS.
    MOVE SPACES TO posix-nm
    MOVE 0 TO n set-neg
    COMPUTE pk = p + 2
    PERFORM PEEK
    IF ch1 = 94
        MOVE 1 TO set-neg
        ADD 1 TO pk
    END-IF
    PERFORM UNTIL pk > blen
        PERFORM PEEK
        IF ch1 < 97 OR ch1 > 122 EXIT PERFORM END-IF
        ADD 1 TO n
        IF n <= 8
            MOVE ch1 TO bn
            MOVE bx TO posix-nm(n:1)
        END-IF
        ADD 1 TO pk
    END-PERFORM
    PERFORM PEEK
    MOVE ch1 TO ch2
    ADD 1 TO pk
    PERFORM PEEK
    IF ch2 = 58 AND ch1 = 93
        COMPUTE eoff = p + 1
        IF n > 8 MOVE "?" TO posix-nm END-IF
        COMPUTE p = pk + 1
        PERFORM NAMED-SET
        MOVE 2 TO esc-kind
        MOVE 1 TO set-esc
    ELSE
        PERFORM NEXT-CHAR
    END-IF.

*> ---- names ----------------------------------------------------------------
*> a group name at p: name-h, name-l; p moves to its terminator
READ-NAME.
    COMPUTE name-h = bh + p - 1
    MOVE 0 TO name-l
    PERFORM GETC
    IF cx >= 48 AND cx <= 57
        MOVE "subpattern name must start with a non-digit" TO emsg
        COMPUTE eoff = p - 1
        PERFORM FAIL-COMPILE
    END-IF
    PERFORM UNTIL p > blen
        PERFORM GETC
        IF NOT ((cx >= 48 AND cx <= 57) OR (cx >= 65 AND cx <= 90)
                OR (cx >= 97 AND cx <= 122) OR cx = 95 OR (f-u = 1 AND cx >= 128))
            EXIT PERFORM
        END-IF
        ADD 1 TO name-l
        ADD 1 TO p
    END-PERFORM
    PERFORM GETC
    IF name-l = 0 AND cx < 0
        MOVE "subpattern name expected" TO emsg
        MOVE blen TO eoff
        PERFORM FAIL-COMPILE
    END-IF
    IF name-l = 0 OR NOT (cx = 62 OR cx = 39 OR cx = 125 OR cx = 41)
        MOVE "syntax error in subpattern name (missing terminator?)" TO emsg
        COMPUTE eoff = p - 1
        PERFORM FAIL-COMPILE
    END-IF.

*> a reference to the name just read: a-v
NAME-REF.
    IF npend >= 100
        PERFORM FAIL-LARGE
    END-IF
    ADD 1 TO npend
    MOVE name-h TO pd-h(npend)
    MOVE name-l TO pd-l(npend)
    COMPUTE a-v = 0 - npend.

*> ---- groups -----------------------------------------------------------
PUSH-GROUP.
    IF depth >= 250
        MOVE "parentheses are too deeply nested" TO emsg
        COMPUTE eoff = p - 1
        PERFORM FAIL-COMPILE
    END-IF
    ADD 1 TO depth
    INITIALIZE grp(depth)
    MOVE flags TO g-flags(depth)
    MOVE at-p TO g-open(depth).

*> the group's alternatives start at the next instruction
BEGIN-ALT.
    COMPUTE g-alt(depth) = rx-ninst + 1
    IF g-type(depth) = G-BEHIND OR g-type(depth) = G-NBEHIND
        MOVE RX-OP-BACK TO op-v
        PERFORM EMIT0
    END-IF
    MOVE 0 TO atom-ok merge-ok.

OPEN-CAPTURE.
    IF ncap >= RX-MAXCAP
        MOVE "too many capturing groups" TO emsg
        COMPUTE eoff = p - 1
        PERFORM FAIL-COMPILE
    END-IF
    ADD 1 TO ncap
    PERFORM NEW-REG
    PERFORM PUSH-GROUP
    MOVE G-CAP TO g-type(depth)
    MOVE ncap TO g-num(depth)
    MOVE nreg TO g-reg(depth)
    MOVE RX-OP-MARK TO op-v
    MOVE nreg TO a-v
    MOVE 0 TO b-v c-v
    PERFORM EMIT-OP
    MOVE rx-ninst TO g-start(depth)
    PERFORM BEGIN-ALT.

OPEN-NAMED.
    PERFORM READ-NAME
    PERFORM GETC
    IF cx NOT = 62 AND cx NOT = 39
        MOVE "syntax error in subpattern name (missing terminator?)" TO emsg
        COMPUTE eoff = p - 1
        PERFORM FAIL-COMPILE
    END-IF
    PERFORM VARYING i FROM name1 BY 1 UNTIL i > rx-nname
        IF nm-l(i) = name-l
            IF g-heap(nm-h(i):name-l) = g-heap(name-h:name-l)
                MOVE "two named subpatterns have the same name (PCRE2_DUPNAMES not set)" TO emsg
                MOVE p TO eoff
                PERFORM FAIL-COMPILE
            END-IF
        END-IF
    END-PERFORM
    IF rx-nname >= RX-MAXNAME
        PERFORM FAIL-LARGE
    END-IF
    ADD 1 TO rx-nname
    COMPUTE nm-group(rx-nname) = ncap + 1
    MOVE name-h TO nm-h(rx-nname)
    MOVE name-l TO nm-l(rx-nname)
    ADD 1 TO p
    PERFORM OPEN-CAPTURE.

*> a group of kind k, whose instructions start here
OPEN-KIND.
    PERFORM PUSH-GROUP
    MOVE k TO g-type(depth)
    COMPUTE g-start(depth) = rx-ninst + 1
    EVALUATE k
        WHEN G-ATOMIC
            PERFORM NEW-REG
            MOVE nreg TO g-reg(depth) a-v
            MOVE RX-OP-ATOMBEG TO op-v
            MOVE 0 TO b-v c-v
            PERFORM EMIT-OP
        WHEN G-AHEAD
        WHEN G-BEHIND
            PERFORM NEW-REG
            MOVE nreg TO g-reg(depth) a-v
            PERFORM NEW-REG
            MOVE nreg TO g-reg2(depth) b-v
            MOVE RX-OP-LOOKBEG TO op-v
            MOVE 0 TO c-v
            PERFORM EMIT-OP
        WHEN G-NAHEAD
        WHEN G-NBEHIND
            PERFORM NEW-REG
            MOVE nreg TO g-reg(depth) b-v
            MOVE RX-OP-NLOOKBEG TO op-v
            MOVE 0 TO a-v c-v
            PERFORM EMIT-OP
        WHEN G-RESET
            MOVE ncap TO g-base(depth) g-max(depth)
    END-EVALUATE
    PERFORM BEGIN-ALT.

OPEN-GROUP.
    MOVE p TO at-p
    ADD 1 TO p
    PERFORM GETC
    COMPUTE pk = p + 1
    PERFORM PEEK
    IF cx = 42 AND (ch1 = 58 OR (ch1 >= 65 AND ch1 <= 90))
        CALL "unsupported" USING "preg: (*VERB) in a pattern\"
        MOVE 0 TO slot
        GOBACK
    END-IF
    IF cx NOT = 63
        IF f-n = 1
            MOVE G-PLAIN TO k
            PERFORM OPEN-KIND
        ELSE
            PERFORM OPEN-CAPTURE
        END-IF
        EXIT PARAGRAPH
    END-IF
    ADD 1 TO p
    PERFORM GETC
    COMPUTE pk = p + 1
    PERFORM PEEK
    IF cx = 82 OR cx = 38 OR cx = 43 OR (cx >= 48 AND cx <= 57)
       OR (cx = 80 AND ch1 = 62) OR (cx = 45 AND ch1 >= 48 AND ch1 <= 57)
        CALL "unsupported" USING "preg: a recursive subpattern\"
        MOVE 0 TO slot
        GOBACK
    END-IF
    EVALUATE TRUE
        WHEN cx = 58   *> (?:
            ADD 1 TO p
            MOVE G-PLAIN TO k
            PERFORM OPEN-KIND
        WHEN cx = 62   *> (?>
            ADD 1 TO p
            MOVE G-ATOMIC TO k
            PERFORM OPEN-KIND
        WHEN cx = 61   *> (?=
            ADD 1 TO p
            MOVE G-AHEAD TO k
            PERFORM OPEN-KIND
        WHEN cx = 33   *> (?!
            ADD 1 TO p
            MOVE G-NAHEAD TO k
            PERFORM OPEN-KIND
        WHEN cx = 60 AND ch1 = 61   *> (?<=
            ADD 2 TO p
            MOVE G-BEHIND TO k
            PERFORM OPEN-KIND
        WHEN cx = 60 AND ch1 = 33   *> (?<!
            ADD 2 TO p
            MOVE G-NBEHIND TO k
            PERFORM OPEN-KIND
        WHEN cx = 60 OR cx = 39     *> (?<name> (?'name'
            ADD 1 TO p
            PERFORM OPEN-NAMED
        WHEN cx = 80 AND ch1 = 60   *> (?P<name>
            ADD 2 TO p
            PERFORM OPEN-NAMED
        WHEN cx = 80 AND ch1 = 61   *> (?P=name)
            ADD 2 TO p
            PERFORM READ-NAME
            ADD 1 TO p
            PERFORM NAME-REF
            PERFORM EMIT-BACKREF
        WHEN cx = 35   *> (?#comment)
            PERFORM UNTIL p > blen
                PERFORM GETC
                IF cx = 41 EXIT PERFORM END-IF
                ADD 1 TO p
            END-PERFORM
            IF p > blen
                MOVE "missing ) after (?# comment" TO emsg
                MOVE blen TO eoff
                PERFORM FAIL-COMPILE
            END-IF
            ADD 1 TO p
        WHEN cx = 124  *> (?|
            ADD 1 TO p
            MOVE G-RESET TO k
            PERFORM OPEN-KIND
        WHEN cx = 40   *> (?(n)yes|no)
            ADD 1 TO p
            PERFORM OPEN-COND
        WHEN cx = 105 OR cx = 109 OR cx = 115 OR cx = 120 OR cx = 85
             OR cx = 110 OR cx = 74 OR cx = 45 OR cx = 41
            PERFORM INLINE-FLAGS
        WHEN OTHER
            MOVE "unrecognized character after (? or (?-" TO emsg
            COMPUTE eoff = p - 1
            PERFORM FAIL-COMPILE
    END-EVALUATE.

*> (?imsx-imsx) or (?imsx-imsx: with p on the first letter
INLINE-FLAGS.
    MOVE 1 TO flag-val
    MOVE flags TO old-flags
    PERFORM UNTIL p > blen
        PERFORM GETC
        EVALUATE cx
            WHEN 105 MOVE flag-val TO f-i
            WHEN 109 MOVE flag-val TO f-m
            WHEN 115 MOVE flag-val TO f-s
            WHEN 120 MOVE flag-val TO f-x
            WHEN 85 MOVE flag-val TO f-ungreedy
            WHEN 110 MOVE flag-val TO f-n
            WHEN 74 CONTINUE
            WHEN 45 MOVE 0 TO flag-val
            WHEN OTHER EXIT PERFORM
        END-EVALUATE
        ADD 1 TO p
    END-PERFORM
    EVALUATE cx
        WHEN 41
            ADD 1 TO p
            MOVE 0 TO atom-ok merge-ok
        WHEN 58
            ADD 1 TO p
            PERFORM PUSH-GROUP
            MOVE old-flags TO g-flags(depth)
            MOVE G-PLAIN TO g-type(depth)
            COMPUTE g-start(depth) = rx-ninst + 1
            PERFORM BEGIN-ALT
        WHEN OTHER
            MOVE "unrecognized character after (? or (?-" TO emsg
            COMPUTE eoff = p - 1
            PERFORM FAIL-COMPILE
    END-EVALUATE.

OPEN-COND.
    MOVE p TO pk
    PERFORM SCAN-NUM
    IF ndig > 0
        COMPUTE w = p - 2
        MOVE pk TO p
        MOVE num TO a-v
        PERFORM GETC
    ELSE
        PERFORM GETC
        IF cx NOT = 60 AND cx NOT = 39
            CALL "unsupported" USING "preg: this conditional group\"
            MOVE 0 TO slot
            GOBACK
        END-IF
        ADD 1 TO p
        PERFORM READ-NAME
        ADD 1 TO p
        PERFORM NAME-REF
        PERFORM GETC
    END-IF
    IF cx NOT = 41
        MOVE "missing closing parenthesis" TO emsg
        COMPUTE eoff = p - 1
        PERFORM FAIL-COMPILE
    END-IF
    ADD 1 TO p
    PERFORM PUSH-GROUP
    MOVE G-COND TO g-type(depth)
    COMPUTE g-start(depth) = rx-ninst + 1
    MOVE RX-OP-COND TO op-v
    MOVE 0 TO b-v
    IF a-v < 0
        COMPUTE j = 0 - a-v
        COMPUTE c-v = pd-h(j) - bh
    ELSE
        MOVE w TO c-v
    END-IF
    PERFORM EMIT-OP
    PERFORM BEGIN-ALT.

*> the lookbehind alternative from g-alt has a fixed length: give it to BACK
FIXED-LENGTH.
    IF g-type(depth) = G-BEHIND OR g-type(depth) = G-NBEHIND
        COMPUTE fx-from = g-alt(depth) + 1
        PERFORM MEASURE
        MOVE fx-len TO rx-a(g-alt(depth))
    END-IF.

*> characters matched by every path from fx-from to the end of the code
MEASURE.
    COMPUTE n = rx-ninst + 1
    PERFORM VARYING i FROM fx-from BY 1 UNTIL i > n
        MOVE -1 TO dist(i)
    END-PERFORM
    MOVE 0 TO dist(fx-from)
    PERFORM VARYING i FROM fx-from BY 1 UNTIL i > rx-ninst
        IF dist(i) >= 0
            MOVE dist(i) TO fx-d
            COMPUTE fx-t = i + 1
            EVALUATE rx-op(i)
                WHEN RX-OP-CHAR
                WHEN RX-OP-CHARI
                WHEN RX-OP-SET
                WHEN RX-OP-USET
                WHEN RX-OP-ANY
                WHEN RX-OP-ALLANY
                    ADD 1 TO fx-d
                    PERFORM REACH
                WHEN RX-OP-STR
                    PERFORM VARYING j FROM rx-a(i) BY 1 UNTIL j >= rx-a(i) + rx-b(i)
                        MOVE rx-lit(j:1) TO bx
                        IF f-u = 0 OR bn < 128 OR bn > 191
                            ADD 1 TO fx-d
                        END-IF
                    END-PERFORM
                    PERFORM REACH
                WHEN RX-OP-REP
                    IF rx-a(i) NOT = rx-b(i) PERFORM FAIL-BEHIND END-IF
                    ADD rx-a(i) TO fx-d
                    COMPUTE fx-t = i + 2
                    PERFORM REACH
                WHEN RX-OP-SPLIT
                    COMPUTE fx-t = i + rx-a(i)
                    PERFORM REACH
                    COMPUTE fx-t = i + rx-b(i)
                    PERFORM REACH
                WHEN RX-OP-JMP
                    COMPUTE fx-t = i + rx-a(i)
                    PERFORM REACH
                WHEN RX-OP-NLOOKBEG
                    COMPUTE fx-t = i + rx-a(i)
                    PERFORM REACH
                WHEN RX-OP-LOOKBEG
                    PERFORM VARYING j FROM i BY 1 UNTIL j > rx-ninst
                        IF rx-op(j) = RX-OP-LOOKEND AND rx-a(j) = rx-a(i)
                            EXIT PERFORM
                        END-IF
                    END-PERFORM
                    COMPUTE fx-t = j + 1
                    PERFORM REACH
                WHEN RX-OP-BACKREF
                WHEN RX-OP-ANYNL
                WHEN RX-OP-LOOP
                WHEN RX-OP-COND
                    PERFORM FAIL-BEHIND
                WHEN OTHER
                    PERFORM REACH
            END-EVALUATE
        END-IF
    END-PERFORM
    MOVE dist(n) TO fx-len
    IF fx-len < 0
        MOVE 0 TO fx-len
    END-IF.

REACH.
    IF fx-t <= i OR fx-t > n
        PERFORM FAIL-BEHIND
    END-IF
    IF dist(fx-t) < 0
        MOVE fx-d TO dist(fx-t)
    ELSE
        IF dist(fx-t) NOT = fx-d
            PERFORM FAIL-BEHIND
        END-IF
    END-IF.

FAIL-BEHIND.
    MOVE "lookbehind assertion is not fixed length" TO emsg
    COMPUTE eoff = g-open(depth) - 1
    PERFORM FAIL-COMPILE.

*> "|": a choice goes before the alternative just ended, and a jump after it
ALTERNATIVE.
    ADD 1 TO p
    PERFORM FIXED-LENGTH
    ADD 1 TO g-nalt(depth)
    IF g-type(depth) = G-COND
        IF g-nalt(depth) > 1
            MOVE "conditional subpattern contains more than two branches" TO emsg
            COMPUTE eoff = p - 1
            PERFORM FAIL-COMPILE
        END-IF
        MOVE RX-OP-JMP TO op-v
        MOVE g-chain(depth) TO a-v
        MOVE 0 TO b-v c-v
        PERFORM EMIT-OP
        MOVE rx-ninst TO g-chain(depth)
        COMPUTE rx-b(g-start(depth)) = rx-ninst + 1 - g-start(depth)
    ELSE
        IF g-type(depth) = G-RESET
            IF ncap > g-max(depth) MOVE ncap TO g-max(depth) END-IF
            MOVE g-base(depth) TO ncap
        END-IF
        MOVE g-alt(depth) TO q-pc
        MOVE RX-OP-SPLIT TO op-v
        MOVE 1 TO a-v
        COMPUTE b-v = rx-ninst + 3 - q-pc
        MOVE 0 TO c-v
        PERFORM INSERT-AT
        MOVE RX-OP-JMP TO op-v
        MOVE g-chain(depth) TO a-v
        MOVE 0 TO b-v
        PERFORM EMIT-OP
        MOVE rx-ninst TO g-chain(depth)
    END-IF
    PERFORM BEGIN-ALT.

*> point the jumps of the innermost group's alternatives past its end
PATCH-CHAIN.
    MOVE g-chain(depth) TO j
    PERFORM UNTIL j = 0
        MOVE rx-a(j) TO k
        COMPUTE rx-a(j) = rx-ninst + 1 - j
        MOVE k TO j
    END-PERFORM.

CLOSE-GROUP.
    IF depth = 1
        MOVE "unmatched closing parenthesis" TO emsg
        COMPUTE eoff = p - 1
        PERFORM FAIL-COMPILE
    END-IF
    ADD 1 TO p
    PERFORM FIXED-LENGTH
    PERFORM PATCH-CHAIN
    MOVE 0 TO a-v b-v c-v
    EVALUATE g-type(depth)
        WHEN G-CAP
            MOVE RX-OP-CLOSE TO op-v
            MOVE g-num(depth) TO a-v
            MOVE g-reg(depth) TO b-v
            PERFORM EMIT-OP
        WHEN G-ATOMIC
            MOVE RX-OP-ATOMEND TO op-v
            MOVE g-reg(depth) TO a-v
            PERFORM EMIT-OP
        WHEN G-AHEAD
        WHEN G-BEHIND
            MOVE RX-OP-LOOKEND TO op-v
            MOVE g-reg(depth) TO a-v
            MOVE g-reg2(depth) TO b-v
            PERFORM EMIT-OP
        WHEN G-NAHEAD
        WHEN G-NBEHIND
            MOVE RX-OP-NLOOKEND TO op-v
            MOVE g-reg(depth) TO b-v
            PERFORM EMIT-OP
            COMPUTE rx-a(g-start(depth)) = rx-ninst + 1 - g-start(depth)
        WHEN G-COND
            IF g-nalt(depth) = 0
                COMPUTE rx-b(g-start(depth)) = rx-ninst + 1 - g-start(depth)
            END-IF
        WHEN G-RESET
            IF g-max(depth) > ncap MOVE g-max(depth) TO ncap END-IF
    END-EVALUATE
    MOVE g-start(depth) TO atom-s
    MOVE g-flags(depth) TO flags
    SUBTRACT 1 FROM depth
    MOVE 1 TO atom-ok
    MOVE 0 TO merge-ok.

*> ---- quantifiers --------------------------------------------------------
*> q-min and q-max read, p just past them
QUANTIFY.
    IF atom-ok = 0
        MOVE "quantifier does not follow a repeatable item" TO emsg
        COMPUTE eoff = p - 2
        PERFORM FAIL-COMPILE
    END-IF
    MOVE 1 TO q-mode
    PERFORM SKIP-X
    PERFORM GETC
    IF cx = 63
        MOVE 2 TO q-mode
        ADD 1 TO p
    END-IF
    IF cx = 43
        MOVE 3 TO q-mode
        ADD 1 TO p
    END-IF
    IF f-ungreedy = 1 AND q-mode < 3
        COMPUTE q-mode = 3 - q-mode
    END-IF
    MOVE 0 TO atom-ok merge-ok
    IF atom-s > rx-ninst
        EXIT PARAGRAPH
    END-IF
    IF atom-s = rx-ninst
       AND (rx-op(atom-s) = RX-OP-CHAR OR RX-OP-CHARI OR RX-OP-SET
            OR RX-OP-USET OR RX-OP-ANY OR RX-OP-ALLANY)
        IF q-min NOT = 1 OR q-max NOT = 1
            MOVE atom-s TO q-pc
            MOVE RX-OP-REP TO op-v
            MOVE q-min TO a-v
            MOVE q-max TO b-v
            MOVE q-mode TO c-v
            PERFORM INSERT-AT
        END-IF
        EXIT PARAGRAPH
    END-IF
    COMPUTE blk-n = rx-ninst - atom-s + 1
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > blk-n
        MOVE rx-inst(atom-s + i - 1) TO blk-i(i)
    END-PERFORM
    COMPUTE rx-ninst = atom-s - 1
    IF q-mode = 3
        PERFORM NEW-REG
        MOVE nreg TO q-reg a-v
        MOVE RX-OP-ATOMBEG TO op-v
        MOVE 0 TO b-v c-v
        PERFORM EMIT-OP
    END-IF
    PERFORM q-min TIMES
        PERFORM PASTE
    END-PERFORM
    IF q-max < 0
        PERFORM NEW-REG
        MOVE nreg TO q-reg2
        MOVE RX-OP-SPLIT TO op-v
        PERFORM EMIT0
        MOVE rx-ninst TO q-pc
        MOVE RX-OP-MARK TO op-v
        MOVE q-reg2 TO a-v
        PERFORM EMIT-OP
        PERFORM PASTE
        MOVE RX-OP-LOOP TO op-v
        MOVE q-reg2 TO a-v
        MOVE 1 TO b-v
        COMPUTE c-v = q-pc - rx-ninst - 1
        PERFORM EMIT-OP
        MOVE 1 TO rx-a(q-pc)
        COMPUTE rx-b(q-pc) = rx-ninst + 1 - q-pc
        PERFORM LAZY-SWAP
    ELSE
        MOVE 0 TO q-chain
        COMPUTE w = q-max - q-min
        PERFORM w TIMES
            MOVE RX-OP-SPLIT TO op-v
            MOVE q-chain TO b-v
            MOVE 1 TO a-v
            MOVE 0 TO c-v
            PERFORM EMIT-OP
            MOVE rx-ninst TO q-chain
            PERFORM PASTE
        END-PERFORM
        PERFORM UNTIL q-chain = 0
            MOVE q-chain TO q-pc
            MOVE rx-b(q-pc) TO q-chain
            COMPUTE rx-b(q-pc) = rx-ninst + 1 - q-pc
            PERFORM LAZY-SWAP
        END-PERFORM
    END-IF
    IF q-mode = 3
        MOVE RX-OP-ATOMEND TO op-v
        MOVE q-reg TO a-v
        MOVE 0 TO b-v c-v
        PERFORM EMIT-OP
    END-IF.

LAZY-SWAP.
    IF q-mode = 2
        MOVE rx-a(q-pc) TO n
        MOVE rx-b(q-pc) TO rx-a(q-pc)
        MOVE n TO rx-b(q-pc)
    END-IF.

*> ---- the finished program ------------------------------------------------
FINISH.
    *> references by name and by number must name a group
    PERFORM VARYING pc FROM g-start(1) BY 1 UNTIL pc > rx-ninst
        IF rx-op(pc) = RX-OP-BACKREF OR rx-op(pc) = RX-OP-COND
            IF rx-a(pc) < 0
                COMPUTE j = 0 - rx-a(pc)
                MOVE 0 TO rx-a(pc)
                PERFORM VARYING i FROM name1 BY 1 UNTIL i > rx-nname
                    IF nm-l(i) = pd-l(j)
                        IF g-heap(nm-h(i):nm-l(i)) = g-heap(pd-h(j):pd-l(j))
                            MOVE nm-group(i) TO rx-a(pc)
                        END-IF
                    END-IF
                END-PERFORM
            END-IF
            IF rx-a(pc) > ncap OR rx-a(pc) = 0
                MOVE "reference to non-existent subpattern" TO emsg
                MOVE rx-c(pc) TO eoff
                IF eoff = 0 MOVE blen TO eoff END-IF
                PERFORM FAIL-COMPILE
            END-IF
        END-IF
    END-PERFORM
    ADD 1 TO rx-npat
    MOVE rx-npat TO slot
    MOVE sh TO pt-h(slot)
    MOVE sl TO pt-l(slot)
    MOVE g-start(1) TO pt-start(slot)
    MOVE ncap TO pt-ncap(slot)
    MOVE f-u TO pt-utf(slot)
    MOVE name1 TO pt-name(slot)
    COMPUTE pt-nnames(slot) = rx-nname - name1 + 1
    MOVE f-anch TO pt-anchor(slot)
    MOVE 0 TO pt-first(slot)
    IF pt-anchor(slot) = 0
        PERFORM FIND-ANCHOR
    END-IF
    IF pt-anchor(slot) NOT = 1
        PERFORM FIRST-BYTES
    END-IF
    PERFORM REQUIRED-BYTE.

*> the last literal that no jump or option passes over: a subject without it
*> cannot match, however the rest would backtrack (PCRE does the same)
REQUIRED-BYTE.
    MOVE -1 TO pt-need(slot)
    MOVE 0 TO fx-t
    MOVE g-start(1) TO pc
    PERFORM UNTIL pc > rx-ninst
        EVALUATE rx-op(pc)
            WHEN RX-OP-CHAR
                IF pc >= fx-t MOVE rx-a(pc) TO pt-need(slot) END-IF
            WHEN RX-OP-STR
                IF pc >= fx-t
                    MOVE rx-lit(rx-a(pc) + rx-b(pc) - 1:1) TO bx
                    MOVE bn TO pt-need(slot)
                END-IF
            WHEN RX-OP-SPLIT
                COMPUTE k = pc + FUNCTION MAX(rx-a(pc), rx-b(pc))
                IF k > fx-t MOVE k TO fx-t END-IF
            WHEN RX-OP-JMP
            WHEN RX-OP-NLOOKBEG
                COMPUTE k = pc + rx-a(pc)
                IF k > fx-t MOVE k TO fx-t END-IF
            WHEN RX-OP-COND
                COMPUTE k = pc + rx-b(pc)
                IF k > fx-t MOVE k TO fx-t END-IF
            WHEN RX-OP-REP
                *> the atom of a repeat: needed only when it must occur
                IF rx-a(pc) = 0 ADD 1 TO pc END-IF
            WHEN RX-OP-LOOKBEG
                PERFORM VARYING k FROM pc BY 1 UNTIL k > rx-ninst
                    IF rx-op(k) = RX-OP-LOOKEND AND rx-a(k) = rx-a(pc)
                        EXIT PERFORM
                    END-IF
                END-PERFORM
                MOVE k TO pc
        END-EVALUATE
        ADD 1 TO pc
    END-PERFORM.

*> a pattern that can only match at the offset, or at starts of lines
FIND-ANCHOR.
    MOVE g-start(1) TO pc
    PERFORM UNTIL rx-op(pc) NOT = RX-OP-MARK
        ADD 1 TO pc
    END-PERFORM
    EVALUATE rx-op(pc)
        WHEN RX-OP-BOL MOVE 1 TO pt-anchor(slot)
        WHEN RX-OP-GSTART MOVE 1 TO pt-anchor(slot)
        WHEN RX-OP-MBOL MOVE 2 TO pt-anchor(slot)
        *> a leading .* : a match further along would also match from here
        WHEN RX-OP-REP
            IF rx-a(pc) = 0 AND rx-b(pc) < 0 AND rx-c(pc) = 1
                IF rx-op(pc + 1) = RX-OP-ALLANY MOVE 1 TO pt-anchor(slot) END-IF
                IF rx-op(pc + 1) = RX-OP-ANY MOVE 2 TO pt-anchor(slot) END-IF
                PERFORM VARYING i FROM pc BY 1 UNTIL i > rx-ninst
                    IF rx-op(i) = RX-OP-BACKREF
                        MOVE 0 TO pt-anchor(slot)
                    END-IF
                END-PERFORM
            END-IF
    END-EVALUATE.

*> the set of bytes a match can begin with, when that is easy to tell
FIRST-BYTES.
    MOVE ALL "0" TO bm
    MOVE 1 TO ntodo fb-ok
    MOVE g-start(1) TO todo(1)
    MOVE 0 TO nseen
    PERFORM UNTIL ntodo = 0 OR fb-ok = 0
        MOVE todo(ntodo) TO pc
        SUBTRACT 1 FROM ntodo
        ADD 1 TO nseen
        IF nseen > 300 OR ntodo > 390
            MOVE 0 TO fb-ok
            EXIT PERFORM
        END-IF
        EVALUATE rx-op(pc)
            WHEN RX-OP-CHAR
                MOVE "1" TO bm(rx-a(pc) + 1:1)
            WHEN RX-OP-CHARI
                MOVE "1" TO bm(rx-a(pc) + 1:1)
                MOVE "1" TO bm(rx-b(pc) + 1:1)
            WHEN RX-OP-STR
                MOVE rx-lit(rx-a(pc):1) TO bx
                MOVE "1" TO bm(bn + 1:1)
            WHEN RX-OP-SET
                PERFORM VARYING i FROM 1 BY 1 UNTIL i > 256
                    IF cls-map(rx-a(pc))(i:1) = "1" MOVE "1" TO bm(i:1) END-IF
                END-PERFORM
            WHEN RX-OP-USET
                PERFORM VARYING i FROM 1 BY 1 UNTIL i > 128
                    IF cls-map(rx-a(pc))(i:1) = "1" MOVE "1" TO bm(i:1) END-IF
                END-PERFORM
                *> any multi-byte lead byte
                MOVE ALL "1" TO bm(193:64)
            WHEN RX-OP-REP
                IF rx-a(pc) = 0
                    ADD 1 TO ntodo
                    COMPUTE todo(ntodo) = pc + 2
                END-IF
                ADD 1 TO ntodo
                COMPUTE todo(ntodo) = pc + 1
            WHEN RX-OP-SPLIT
                ADD 1 TO ntodo
                COMPUTE todo(ntodo) = pc + rx-a(pc)
                ADD 1 TO ntodo
                COMPUTE todo(ntodo) = pc + rx-b(pc)
            WHEN RX-OP-JMP
                ADD 1 TO ntodo
                COMPUTE todo(ntodo) = pc + rx-a(pc)
            WHEN RX-OP-MARK
            WHEN RX-OP-CLOSE
            WHEN RX-OP-SETSTART
            WHEN RX-OP-ATOMBEG
                ADD 1 TO ntodo
                COMPUTE todo(ntodo) = pc + 1
            WHEN OTHER
                MOVE 0 TO fb-ok
        END-EVALUATE
    END-PERFORM
    IF fb-ok = 1 AND rx-ncls < RX-MAXCLS
        ADD 1 TO rx-ncls
        MOVE bm TO cls-map(rx-ncls)
        MOVE rx-ncls TO pt-first(slot)
    END-IF.

*> ---- errors ---------------------------------------------------------------
FAIL-LARGE.
    MOVE "regular expression is too large" TO emsg
    MOVE blen TO eoff
    PERFORM FAIL-COMPILE.

FAIL-COMPILE.
    MOVE eoff TO eo-ed
    MOVE SPACES TO full-msg
    MOVE 1 TO fm-p
    STRING "Compilation failed: " FUNCTION TRIM(emsg) " at offset "
           FUNCTION TRIM(eo-ed) DELIMITED BY SIZE INTO full-msg WITH POINTER fm-p
    MOVE full-msg TO emsg
    PERFORM FAIL-PLAIN.

FAIL-PLAIN.
    MOVE SPACES TO full-msg
    MOVE 1 TO fm-p
    STRING FUNCTION TRIM(fname) "(): " FUNCTION TRIM(emsg TRAILING)
        DELIMITED BY SIZE INTO full-msg WITH POINTER fm-p
    MOVE 1 TO rx-error
    MOVE 0 TO slot
    GOBACK.
END PROGRAM pcre_compile.

*> pcre_get pattern-cell function-name(32) slot: pcre_compile, and the warning
*> (which may run a PHP error handler that uses regular expressions itself)
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_get IS RECURSIVE.
DATA DIVISION.
LOCAL-STORAGE SECTION.
01 full-msg PIC X(400).
01 fm-p     BINARY-LONG.
LINKAGE SECTION.
01 pat PIC X(16).
01 fname PIC X(32).
01 slot  BINARY-LONG.
PROCEDURE DIVISION USING pat fname slot.
    MOVE 0 TO fm-p
    CALL "pcre_compile" USING pat fname slot full-msg fm-p
    IF slot = 0 AND fm-p > 0
        CALL "pcre_warn" USING full-msg fm-p
    END-IF
    GOBACK.
END PROGRAM pcre_get.

*> pcre_warn text(400) length+1: E_WARNING. rt_warn's text stops at a
*> backslash, which some of PCRE's messages hold, so those are printed here.
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_warn IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 i       BINARY-LONG.
01 n       BINARY-LONG.
01 slashes BINARY-LONG.
01 line-ed PIC Z(9)9.
01 buf     PIC X(1600).
01 o       BINARY-LONG.
01 msg     PIC X(401).
LINKAGE SECTION.
01 p-msg PIC X(400).
01 p-end BINARY-LONG.
PROCEDURE DIVISION USING p-msg p-end.
    COMPUTE n = p-end - 1
    MOVE 0 TO slashes
    PERFORM VARYING i FROM 1 BY 1 UNTIL i > n
        IF p-msg(i:1) = "\" ADD 1 TO slashes END-IF
    END-PERFORM
    IF slashes = 0 OR (g-errh-on = 1 AND g-errh-busy = 0)
        MOVE p-msg(1:n) TO msg
        MOVE "\" TO msg(n + 1:1)
        CALL "rt_warn" USING msg
        GOBACK
    END-IF
    IF g-silence = 0
        MOVE g-line TO line-ed
        MOVE 1 TO o
        STRING x"0A" "Warning: " p-msg(1:n) " in " g-filepath(1:g-filelen)
               " on line " FUNCTION TRIM(line-ed) x"0A"
            DELIMITED BY SIZE INTO buf WITH POINTER o
        SUBTRACT 1 FROM o
        CALL "out_bytes" USING buf o
    END-IF
    GOBACK.
END PROGRAM pcre_warn.
