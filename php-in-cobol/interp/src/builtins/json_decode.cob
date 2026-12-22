>>SOURCE FORMAT IS FREE
*> json_decode(json, associative = null, depth = 512, flags = 0).
*> JSON_OBJECT_AS_ARRAY, JSON_BIGINT_AS_STRING and JSON_THROW_ON_ERROR are
*> honoured; the error code is left for json_last_error() (copy/json.cpy).
*> jsd_value out: parses one value at jd-pos. Recursive; on a failure jd-err
*> holds PHP's error number.
IDENTIFICATION DIVISION.
PROGRAM-ID. jsd_value IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 jd-state EXTERNAL.
   05 jd-pos   BINARY-LONG.   *> next heap offset to read
   05 jd-end   BINARY-LONG.   *> heap offset after the text
   05 jd-err   BINARY-LONG.
   05 jd-assoc BINARY-LONG.
   05 jd-big   BINARY-LONG.
   05 jd-max   BINARY-LONG.
01 bx    PIC X.
01 bv    REDEFINES bx BINARY-CHAR UNSIGNED.
01 bits  BINARY-DOUBLE UNSIGNED.
01 bits-s REDEFINES bits BINARY-DOUBLE SIGNED.
01 st    BINARY-LONG.
01 nl    BINARY-LONG.
01 nb    BINARY-LONG.
01 k     BINARY-LONG.
01 cp    BINARY-LONG.
01 cp2   BINARY-LONG.
01 hv    BINARY-LONG.
01 q1    BINARY-LONG.
01 r1    BINARY-LONG.
01 nd    BINARY-LONG.
01 isf   BINARY-LONG.
01 over  BINARY-LONG.
01 neg   BINARY-LONG.
01 acc   PIC 9(38).
01 sacc  PIC S9(38).
01 std-cls BINARY-LONG VALUE CLS-STD.
01 ch1   PIC X.
LOCAL-STORAGE SECTION.
01 lvl-h  BINARY-LONG.
01 obj-h  BINARY-LONG.
01 is-obj BINARY-LONG.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 nk.
   05 nk-t BINARY-LONG.
   05 nk-h BINARY-LONG.
   05 nk-i BINARY-DOUBLE SIGNED.
01 ev.
   05 ev-t BINARY-LONG.
   05 ev-h BINARY-LONG.
   05 ev-i BINARY-DOUBLE SIGNED.
01 lv     BINARY-LONG.
01 nxt    BINARY-LONG.
01 done-f BINARY-LONG.
01 ost    BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p==.
01 p-lvl BINARY-LONG.
PROCEDURE DIVISION USING p p-lvl.
    MOVE T-NULL TO p-t
    MOVE 0 TO p-h p-i
    MOVE p-lvl TO lv
    PERFORM SKIP-SPACE
    PERFORM PEEK
    EVALUATE TRUE
        WHEN bv = 34
            PERFORM STRING-VALUE
            IF jd-err = 0
                MOVE T-STRING TO p-t
                MOVE kv-h TO p-h
                MOVE kv-i TO p-i
            END-IF
        WHEN bx = "[" OR bx = "{"
            PERFORM CONTAINER
        WHEN bx = "-" OR (bx >= "0" AND bx <= "9")
            PERFORM NUMBER-VALUE
        WHEN jd-pos + 4 <= jd-end AND g-heap(jd-pos:4) = "true"
            ADD 4 TO jd-pos
            MOVE T-TRUE TO p-t
        WHEN jd-pos + 5 <= jd-end AND g-heap(jd-pos:5) = "false"
            ADD 5 TO jd-pos
            MOVE T-FALSE TO p-t
        WHEN jd-pos + 4 <= jd-end AND g-heap(jd-pos:4) = "null"
            ADD 4 TO jd-pos
        WHEN bv >= 128
            MOVE 5 TO jd-err
            PERFORM UTF8-SEQ
            IF nb > 0 MOVE 4 TO jd-err END-IF
        WHEN bv < 32 AND jd-pos < jd-end
            MOVE 3 TO jd-err
        WHEN OTHER
            MOVE 4 TO jd-err
    END-EVALUATE
    GOBACK.

PEEK.
    IF jd-pos < jd-end
        MOVE g-heap(jd-pos:1) TO bx
    ELSE
        MOVE x"00" TO bx
    END-IF.

SKIP-SPACE.
    PERFORM UNTIL jd-pos >= jd-end
        MOVE g-heap(jd-pos:1) TO bx
        IF bv NOT = 32 AND bv NOT = 9 AND bv NOT = 10 AND bv NOT = 13
            EXIT PERFORM
        END-IF
        ADD 1 TO jd-pos
    END-PERFORM.

CONTAINER.
    COMPUTE nxt = lv + 1
    IF nxt > jd-max
        MOVE 1 TO jd-err
        GOBACK
    END-IF
    MOVE 0 TO is-obj done-f lvl-h obj-h
    IF bx = "{" MOVE 1 TO is-obj END-IF
    ADD 1 TO jd-pos
    IF is-obj = 1 AND jd-assoc = 0
        CALL "obj_new" USING std-cls obj-h
        IF obj-h = 0
            MOVE 1 TO jd-err
            GOBACK
        END-IF
        CALL "arr_alloc" USING lvl-h
        MOVE lvl-h TO uo-props(obj-h)
    ELSE
        CALL "arr_alloc" USING lvl-h
    END-IF
    PERFORM SKIP-SPACE
    PERFORM PEEK
    IF (is-obj = 1 AND bx = "}") OR (is-obj = 0 AND bx = "]")
        ADD 1 TO jd-pos
        MOVE 1 TO done-f
    END-IF
    PERFORM UNTIL done-f = 1 OR jd-err NOT = 0 OR g-halt NOT = 0
        IF is-obj = 1
            PERFORM SKIP-SPACE
            PERFORM PEEK
            IF bv NOT = 34
                PERFORM BAD-HERE
                EXIT PERFORM
            END-IF
            PERFORM STRING-VALUE
            IF jd-err NOT = 0 EXIT PERFORM END-IF
            PERFORM SKIP-SPACE
            PERFORM PEEK
            IF bx NOT = ":"
                PERFORM BAD-HERE
                EXIT PERFORM
            END-IF
            ADD 1 TO jd-pos
        END-IF
        CALL "jsd_value" USING ev nxt
        IF jd-err NOT = 0 EXIT PERFORM END-IF
        IF is-obj = 1
            IF jd-assoc = 1
                CALL "arr_norm_key" USING kv nk ost
                CALL "arr_set" USING lvl-h nk ev
            ELSE
                IF kv-i > 0
                    IF g-heap(kv-h:1) = x"00"
                        MOVE 9 TO jd-err
                        EXIT PERFORM
                    END-IF
                END-IF
                CALL "arr_set" USING lvl-h kv ev
            END-IF
        ELSE
            CALL "arr_append" USING lvl-h ev ost
        END-IF
        PERFORM SKIP-SPACE
        PERFORM PEEK
        EVALUATE TRUE
            WHEN bx = ","
                ADD 1 TO jd-pos
            WHEN (is-obj = 1 AND bx = "}") OR (is-obj = 0 AND bx = "]")
                ADD 1 TO jd-pos
                MOVE 1 TO done-f
            WHEN (is-obj = 0 AND bx = "}") OR (is-obj = 1 AND bx = "]")
                MOVE 2 TO jd-err
            WHEN OTHER
                PERFORM BAD-HERE
        END-EVALUATE
    END-PERFORM
    IF jd-err = 0
        IF obj-h > 0
            MOVE T-UOBJ TO p-t
            MOVE obj-h TO p-h
        ELSE
            MOVE T-ARRAY TO p-t
            MOVE lvl-h TO p-h
        END-IF
    END-IF.

*> an unexpected byte: a control character, bad UTF-8, or plain syntax
BAD-HERE.
    PERFORM PEEK
    EVALUATE TRUE
        WHEN jd-pos >= jd-end MOVE 4 TO jd-err
        WHEN bv < 32 MOVE 3 TO jd-err
        WHEN bv >= 128
            MOVE 5 TO jd-err
            PERFORM UTF8-SEQ
            IF nb > 0 MOVE 4 TO jd-err END-IF
        WHEN OTHER MOVE 4 TO jd-err
    END-EVALUATE.

*> nb := length of the UTF-8 character at jd-pos, 0 when it is not one
UTF8-SEQ.
    PERFORM PEEK
    MOVE 0 TO nb
    EVALUATE TRUE
        WHEN bv >= 194 AND bv <= 223 MOVE 2 TO nb COMPUTE cp = bv - 192
        WHEN bv >= 224 AND bv <= 239 MOVE 3 TO nb COMPUTE cp = bv - 224
        WHEN bv >= 240 AND bv <= 244 MOVE 4 TO nb COMPUTE cp = bv - 240
    END-EVALUATE
    IF jd-pos + nb > jd-end MOVE 0 TO nb END-IF
    PERFORM VARYING k FROM 1 BY 1 UNTIL k >= nb
        MOVE g-heap(jd-pos + k:1) TO bx
        IF bv < 128 OR bv > 191
            MOVE 0 TO nb
        ELSE
            COMPUTE cp = cp * 64 + bv - 128
        END-IF
    END-PERFORM
    IF (nb = 3 AND (cp < 2048 OR (cp >= 55296 AND cp <= 57343)))
            OR (nb = 4 AND (cp < 65536 OR cp > 1114111))
        MOVE 0 TO nb
    END-IF.

*> the string at jd-pos (a quote) -> kv, a new heap string
STRING-VALUE.
    ADD 1 TO jd-pos
    MOVE T-STRING TO kv-t
    MOVE g-htop TO kv-h
    MOVE 0 TO done-f
    PERFORM UNTIL done-f = 1 OR jd-err NOT = 0
        IF jd-pos >= jd-end
            MOVE 3 TO jd-err
            EXIT PERFORM
        END-IF
        PERFORM PEEK
        EVALUATE TRUE
            WHEN bv = 34
                ADD 1 TO jd-pos
                MOVE 1 TO done-f
            WHEN bv = 92
                PERFORM UNESCAPE
            WHEN bv < 32
                MOVE 3 TO jd-err
            WHEN bv >= 128
                PERFORM UTF8-SEQ
                IF nb = 0
                    MOVE 5 TO jd-err
                ELSE
                    MOVE g-heap(jd-pos:nb) TO g-heap(g-htop:nb)
                    ADD nb TO g-htop
                    ADD nb TO jd-pos
                END-IF
            WHEN OTHER
                MOVE bx TO g-heap(g-htop:1)
                ADD 1 TO g-htop
                ADD 1 TO jd-pos
        END-EVALUATE
    END-PERFORM
    MOVE 0 TO done-f
    COMPUTE kv-i = g-htop - kv-h.

UNESCAPE.
    ADD 1 TO jd-pos
    PERFORM PEEK
    ADD 1 TO jd-pos
    MOVE -1 TO cp
    EVALUATE bx
        WHEN """" MOVE 34 TO cp
        WHEN "\" MOVE 92 TO cp
        WHEN "/" MOVE 47 TO cp
        WHEN "b" MOVE 8 TO cp
        WHEN "f" MOVE 12 TO cp
        WHEN "n" MOVE 10 TO cp
        WHEN "r" MOVE 13 TO cp
        WHEN "t" MOVE 9 TO cp
        WHEN "u"
            PERFORM HEX4
            IF hv >= 0
                MOVE hv TO cp
                IF cp >= 56320 AND cp <= 57343
                    MOVE 10 TO jd-err
                END-IF
                IF cp >= 55296 AND cp <= 56319 AND jd-pos + 6 <= jd-end
                    IF g-heap(jd-pos:2) = "\u"
                        ADD 2 TO jd-pos
                        MOVE cp TO cp2
                        PERFORM HEX4
                        IF hv >= 56320 AND hv <= 57343
                            COMPUTE cp = 65536 + (cp2 - 55296) * 1024 + hv - 56320
                        ELSE
                            MOVE cp2 TO cp
                            SUBTRACT 6 FROM jd-pos
                        END-IF
                    END-IF
                END-IF
            END-IF
    END-EVALUATE
    IF cp < 0
        MOVE 4 TO jd-err
    ELSE
        PERFORM PUT-CP
    END-IF.

*> four hex digits at jd-pos -> hv, -1 when they are not
HEX4.
    MOVE 0 TO hv
    IF jd-pos + 4 > jd-end
        MOVE -1 TO hv
    ELSE
        PERFORM VARYING k FROM 1 BY 1 UNTIL k > 4 OR hv < 0
            MOVE g-heap(jd-pos:1) TO bx
            EVALUATE TRUE
                WHEN bx >= "0" AND bx <= "9" COMPUTE hv = hv * 16 + bv - 48
                WHEN bx >= "a" AND bx <= "f" COMPUTE hv = hv * 16 + bv - 87
                WHEN bx >= "A" AND bx <= "F" COMPUTE hv = hv * 16 + bv - 55
                WHEN OTHER MOVE -1 TO hv
            END-EVALUATE
            ADD 1 TO jd-pos
        END-PERFORM
    END-IF.

*> code point cp as UTF-8 at the heap top
PUT-CP.
    EVALUATE TRUE
        WHEN cp < 128
            MOVE cp TO bv
            PERFORM PUT-BYTE
        WHEN cp < 2048
            DIVIDE cp BY 64 GIVING q1 REMAINDER r1
            COMPUTE bv = 192 + q1
            PERFORM PUT-BYTE
            COMPUTE bv = 128 + r1
            PERFORM PUT-BYTE
        WHEN cp < 65536
            DIVIDE cp BY 4096 GIVING q1 REMAINDER r1
            COMPUTE bv = 224 + q1
            PERFORM PUT-BYTE
            DIVIDE r1 BY 64 GIVING q1 REMAINDER r1
            COMPUTE bv = 128 + q1
            PERFORM PUT-BYTE
            COMPUTE bv = 128 + r1
            PERFORM PUT-BYTE
        WHEN OTHER
            DIVIDE cp BY 262144 GIVING q1 REMAINDER r1
            COMPUTE bv = 240 + q1
            PERFORM PUT-BYTE
            DIVIDE r1 BY 4096 GIVING q1 REMAINDER r1
            COMPUTE bv = 128 + q1
            PERFORM PUT-BYTE
            DIVIDE r1 BY 64 GIVING q1 REMAINDER r1
            COMPUTE bv = 128 + q1
            PERFORM PUT-BYTE
            COMPUTE bv = 128 + r1
            PERFORM PUT-BYTE
    END-EVALUATE.

PUT-BYTE.
    MOVE bx TO g-heap(g-htop:1)
    ADD 1 TO g-htop.

NUMBER-VALUE.
    MOVE jd-pos TO st
    MOVE 0 TO nd isf over neg acc
    IF bx = "-"
        MOVE 1 TO neg
        ADD 1 TO jd-pos
        PERFORM PEEK
    END-IF
    IF bx = "0"
        ADD 1 TO nd
        ADD 1 TO jd-pos
        PERFORM PEEK
    ELSE
        PERFORM UNTIL bx < "0" OR bx > "9"
            ADD 1 TO nd
            IF over = 0
                COMPUTE acc = acc * 10 + bv - 48
                IF acc > 9223372036854775808 MOVE 1 TO over END-IF
            END-IF
            ADD 1 TO jd-pos
            PERFORM PEEK
        END-PERFORM
    END-IF
    IF nd = 0
        MOVE 4 TO jd-err
        GOBACK
    END-IF
    IF bx = "." AND jd-pos + 1 < jd-end
        IF g-heap(jd-pos + 1:1) >= "0" AND g-heap(jd-pos + 1:1) <= "9"
            MOVE 1 TO isf
            ADD 1 TO jd-pos
            PERFORM SKIP-DIGITS
        END-IF
    END-IF
    IF bx = "e" OR bx = "E"
        MOVE jd-pos TO nl
        ADD 1 TO jd-pos
        PERFORM PEEK
        IF bx = "+" OR bx = "-"
            ADD 1 TO jd-pos
            PERFORM PEEK
        END-IF
        IF bx >= "0" AND bx <= "9"
            MOVE 1 TO isf
            PERFORM SKIP-DIGITS
        ELSE
            MOVE nl TO jd-pos
        END-IF
    END-IF
    COMPUTE nl = jd-pos - st
    IF isf = 0 AND neg = 0 AND acc > 9223372036854775807
        MOVE 1 TO over
    END-IF
    EVALUATE TRUE
        WHEN isf = 0 AND over = 0
            MOVE acc TO sacc
            IF neg = 1 COMPUTE sacc = 0 - sacc END-IF
            MOVE T-INT TO p-t
            MOVE sacc TO p-i
        WHEN isf = 0 AND jd-big = 1
            CALL "str_make" USING g-heap(st:nl) nl p
        WHEN OTHER
            CALL "fp_parse" USING g-heap(st:nl) nl bits
            MOVE T-FLOAT TO p-t
            MOVE bits-s TO p-i
    END-EVALUATE.

SKIP-DIGITS.
    PERFORM PEEK
    PERFORM UNTIL bx < "0" OR bx > "9"
        ADD 1 TO jd-pos
        PERFORM PEEK
    END-PERFORM.
END PROGRAM jsd_value.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_json_decode IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "json.cpy".
01 jd-state EXTERNAL.
   05 jd-pos   BINARY-LONG.
   05 jd-end   BINARY-LONG.
   05 jd-err   BINARY-LONG.
   05 jd-assoc BINARY-LONG.
   05 jd-big   BINARY-LONG.
   05 jd-max   BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 zero-n  BINARY-LONG VALUE 0.
01 ok      BINARY-LONG.
01 flags   BINARY-DOUBLE SIGNED.
01 depth-v BINARY-DOUBLE SIGNED.
01 q       BINARY-DOUBLE SIGNED.
01 bit-oa  BINARY-LONG.
01 bit-big BINARY-LONG.
01 bit-thr BINARY-LONG.
01 flag    BINARY-LONG.
01 nm      PIC X(48).
01 msg     PIC X(80).
01 ml      BINARY-LONG.
01 idx     BINARY-LONG.
01 h       BINARY-LONG.
01 code-v  BINARY-DOUBLE SIGNED.
01 mcell   PIC X(16).
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n four-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_str" USING BI-CALL one-n s
    CALL "bi_arg" USING BI-CALL two-n a
    MOVE 0 TO flags
    IF BI-ARGC >= 4
        CALL "bi_int" USING BI-CALL four-n flags
    END-IF
    MOVE 512 TO depth-v
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n depth-v
    END-IF
    IF depth-v < 1
        CALL "rt_throw" USING "ValueError\" "json_decode(): Argument #3 ($depth) must be greater than 0\"
        GOBACK
    END-IF
    IF depth-v > 2147483647
        CALL "rt_throw" USING "ValueError\" "json_decode(): Argument #3 ($depth) must be less than 2147483647\"
        GOBACK
    END-IF
    DIVIDE flags BY 2 GIVING q REMAINDER bit-big
    MOVE bit-big TO bit-oa
    DIVIDE q BY 2 GIVING q REMAINDER bit-big
    DIVIDE flags BY 4194304 GIVING q
    DIVIDE q BY 2 GIVING q REMAINDER bit-thr
    IF a-t = T-NULL
        MOVE bit-oa TO jd-assoc
    ELSE
        CALL "val_bool" USING a flag
        MOVE flag TO jd-assoc
    END-IF
    MOVE bit-big TO jd-big
    MOVE depth-v TO jd-max
    MOVE 0 TO jd-err
    MOVE s-h TO jd-pos
    COMPUTE jd-end = s-h + s-i
    IF s-i = 0
        MOVE 4 TO jd-err
    ELSE
        CALL "jsd_value" USING res zero-n
        IF jd-err = 0
            PERFORM UNTIL jd-pos >= jd-end
                IF g-heap(jd-pos:1) NOT = " " AND g-heap(jd-pos:1) NOT = x"09"
                        AND g-heap(jd-pos:1) NOT = x"0A" AND g-heap(jd-pos:1) NOT = x"0D"
                    MOVE 4 TO jd-err
                    EXIT PERFORM
                END-IF
                ADD 1 TO jd-pos
            END-PERFORM
        END-IF
    END-IF
    IF g-halt NOT = 0 GOBACK END-IF
    MOVE T-NULL TO R-T
    MOVE 0 TO R-H R-I
    IF jd-err = 0
        IF bit-thr = 0 MOVE 0 TO jx-err END-IF
        MOVE res-t TO R-T
        MOVE res-h TO R-H
        MOVE res-i TO R-I
    ELSE
        IF bit-thr = 0
            MOVE jd-err TO jx-err
        ELSE
            PERFORM THROW-IT
        END-IF
    END-IF
    GOBACK.

THROW-IT.
    EVALUATE jd-err
        WHEN 1 MOVE "Maximum stack depth exceeded" TO msg
        WHEN 2 MOVE "State mismatch (invalid or malformed JSON)" TO msg
        WHEN 3 MOVE "Control character error, possibly incorrectly encoded" TO msg
        WHEN 5 MOVE "Malformed UTF-8 characters, possibly incorrectly encoded" TO msg
        WHEN 9 MOVE "The decoded property name is invalid" TO msg
        WHEN 10 MOVE "Single unpaired UTF-16 surrogate in unicode escape" TO msg
        WHEN OTHER MOVE "Syntax error" TO msg
    END-EVALUATE
    MOVE "jsonexception" TO nm
    CALL "exc_lookup" USING nm idx
    ADD CLS-EXC0 TO idx
    MOVE FUNCTION LENGTH(FUNCTION TRIM(msg TRAILING)) TO ml
    CALL "str_make" USING msg ml mcell
    MOVE jd-err TO code-v
    CALL "exc_new" USING idx mcell code-v h
    CALL "vm_throw" USING h.
END PROGRAM bi_json_decode.
