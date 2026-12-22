>>SOURCE FORMAT IS FREE
*> json_encode(value, flags = 0, depth = 512). The text is captured with the
*> output buffer and returned. An encode that fails (a float that is INF or
*> NAN, a string that is not UTF-8, a type JSON has no form for, too deep,
*> a recursion) returns false and sets json_last_error() (copy/json.cpy).
*> Handled: JSON_HEX_TAG/AMP/APOS/QUOT, JSON_FORCE_OBJECT, JSON_PRETTY_PRINT,
*> JSON_UNESCAPED_SLASHES/UNICODE/LINE_TERMINATORS, JSON_PRESERVE_ZERO_FRACTION.
*> Unsupported: JSON_NUMERIC_CHECK, JSON_PARTIAL_OUTPUT_ON_ERROR,
*> JSON_THROW_ON_ERROR, JSON_INVALID_UTF8_*, closures and built-in objects
*> (unsupported where they are met).
*> Arrays are lists ([..]) when their keys are 0, 1, ... in order, otherwise
*> objects. stdClass and user class instances are objects of their public
*> properties (prop_vis).

*> jsn_has flags mask on: on = 1 when the bit mask is set in flags
IDENTIFICATION DIVISION.
PROGRAM-ID. jsn_has.
DATA DIVISION.
WORKING-STORAGE SECTION.
01 q BINARY-LONG.
01 r BINARY-LONG.
LINKAGE SECTION.
01 p-flags BINARY-LONG.
01 p-mask  BINARY-LONG.
01 p-on    BINARY-LONG.
PROCEDURE DIVISION USING p-flags p-mask p-on.
    DIVIDE p-flags BY p-mask GIVING q
    DIVIDE q BY 2 GIVING r REMAINDER p-on
    GOBACK.
END PROGRAM jsn_has.

*> jsn_string cell: writes the string cell as a JSON string, quotes included.
*> Not recursive: its working storage is its own.
IDENTIFICATION DIVISION.
PROGRAM-ID. jsn_string.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "json.cpy".
01 one-n    BINARY-LONG VALUE 1.
01 six-n    BINARY-LONG VALUE 6.
01 q-ch     PIC X VALUE x"22".
01 bs-ch    PIC X VALUE x"5C".
01 slash-ch PIC X VALUE "/".
01 lc       PIC X.
01 ubuf     PIC X(6).
01 hexd     PIC X(16) VALUE "0123456789abcdef".
01 hx       PIC X(4).
01 x4       BINARY-LONG.
01 x5       BINARY-LONG.
01 dig      BINARY-LONG.
01 hv       BINARY-LONG.
01 lv       BINARY-LONG.
01 f-tag    BINARY-LONG.
01 f-amp    BINARY-LONG.
01 f-apos   BINARY-LONG.
01 f-quot   BINARY-LONG.
01 f-slash  BINARY-LONG.
01 f-uni    BINARY-LONG.
01 f-lt     BINARY-LONG.
01 spos      BINARY-LONG.
01 len      BINARY-LONG.
01 bp       BINARY-LONG.
01 bval        BINARY-LONG.
01 nb       BINARY-LONG.
01 cb       BINARY-LONG.
01 cp       BINARY-LONG.
01 cp2      BINARY-LONG.
01 q1       BINARY-LONG.
01 r1       BINARY-LONG.
01 k        BINARY-LONG.
01 gx       BINARY-LONG.
01 bad      BINARY-LONG.
01 mask-tag   BINARY-LONG VALUE 1.
01 mask-amp   BINARY-LONG VALUE 2.
01 mask-apos  BINARY-LONG VALUE 4.
01 mask-quot  BINARY-LONG VALUE 8.
01 mask-slash BINARY-LONG VALUE 64.
01 mask-uni   BINARY-LONG VALUE 256.
01 mask-lt    BINARY-LONG VALUE 2048.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
PROCEDURE DIVISION USING s.
    CALL "jsn_has" USING jx-flags mask-tag f-tag
    CALL "jsn_has" USING jx-flags mask-amp f-amp
    CALL "jsn_has" USING jx-flags mask-apos f-apos
    CALL "jsn_has" USING jx-flags mask-quot f-quot
    CALL "jsn_has" USING jx-flags mask-slash f-slash
    CALL "jsn_has" USING jx-flags mask-uni f-uni
    CALL "jsn_has" USING jx-flags mask-lt f-lt
    CALL "out_bytes" USING q-ch one-n
    MOVE s-i TO len
    MOVE 0 TO spos
    PERFORM UNTIL spos >= len OR jx-fail = 1
        COMPUTE bp = s-h + spos
        COMPUTE bval = FUNCTION ORD(g-heap(bp:1)) - 1
        IF bval < 128
            PERFORM ASCII-CHAR
            ADD 1 TO spos
        ELSE
            PERFORM UTF8-CHAR
        END-IF
    END-PERFORM
    CALL "out_bytes" USING q-ch one-n
    GOBACK.

*> the ASCII byte bval, at bp
ASCII-CHAR.
    EVALUATE TRUE
        WHEN bval = 34
            IF f-quot = 1
                MOVE "0022" TO hx
                PERFORM WRITE-HEX-ESC
            ELSE
                CALL "out_bytes" USING bs-ch one-n
                CALL "out_bytes" USING q-ch one-n
            END-IF
        WHEN bval = 92
            CALL "out_bytes" USING bs-ch one-n
            CALL "out_bytes" USING bs-ch one-n
        WHEN bval = 47
            IF f-slash = 1
                CALL "out_bytes" USING slash-ch one-n
            ELSE
                CALL "out_bytes" USING bs-ch one-n
                CALL "out_bytes" USING slash-ch one-n
            END-IF
        WHEN bval = 8
            MOVE "b" TO lc
            PERFORM WRITE-ESC-LETTER
        WHEN bval = 9
            MOVE "t" TO lc
            PERFORM WRITE-ESC-LETTER
        WHEN bval = 10
            MOVE "n" TO lc
            PERFORM WRITE-ESC-LETTER
        WHEN bval = 12
            MOVE "f" TO lc
            PERFORM WRITE-ESC-LETTER
        WHEN bval = 13
            MOVE "r" TO lc
            PERFORM WRITE-ESC-LETTER
        WHEN bval = 60 AND f-tag = 1
            MOVE "003C" TO hx
            PERFORM WRITE-HEX-ESC
        WHEN bval = 62 AND f-tag = 1
            MOVE "003E" TO hx
            PERFORM WRITE-HEX-ESC
        WHEN bval = 38 AND f-amp = 1
            MOVE "0026" TO hx
            PERFORM WRITE-HEX-ESC
        WHEN bval = 39 AND f-apos = 1
            MOVE "0027" TO hx
            PERFORM WRITE-HEX-ESC
        WHEN bval < 32
            MOVE bval TO hv
            PERFORM WRITE-U4
        WHEN OTHER
            CALL "out_bytes" USING g-heap(bp:1) one-n
    END-EVALUATE.

*> \ followed by the letter lc
WRITE-ESC-LETTER.
    CALL "out_bytes" USING bs-ch one-n
    CALL "out_bytes" USING lc one-n.

*> one multi-byte UTF-8 character at bp (lead byte bval >= 128): checked, then
*> written raw or as \uXXXX (a surrogate pair above U+FFFF)
UTF8-CHAR.
    MOVE 0 TO nb
    IF bval >= 194 AND bval <= 223
        MOVE 2 TO nb
        COMPUTE cp = bval - 192
    END-IF
    IF bval >= 224 AND bval <= 239
        MOVE 3 TO nb
        COMPUTE cp = bval - 224
    END-IF
    IF bval >= 240 AND bval <= 244
        MOVE 4 TO nb
        COMPUTE cp = bval - 240
    END-IF
    IF nb = 0 OR spos + nb > len
        PERFORM UTF8-BAD
    ELSE
        PERFORM VARYING k FROM 1 BY 1 UNTIL k >= nb OR jx-fail = 1
            COMPUTE gx = bp + k
            COMPUTE cb = FUNCTION ORD(g-heap(gx:1)) - 1
            IF cb < 128 OR cb > 191
                PERFORM UTF8-BAD
            ELSE
                COMPUTE cp = cp * 64 + (cb - 128)
            END-IF
        END-PERFORM
        IF jx-fail = 0 AND nb = 3
            IF cp < 2048 OR (cp >= 55296 AND cp <= 57343)
                PERFORM UTF8-BAD
            END-IF
        END-IF
        IF jx-fail = 0 AND nb = 4
            IF cp < 65536 OR cp > 1114111
                PERFORM UTF8-BAD
            END-IF
        END-IF
        IF jx-fail = 0
            PERFORM WRITE-CODEPOINT
            ADD nb TO spos
        END-IF
    END-IF.

*> cp (a valid code point, not ASCII), of nb bytes at bp, as JSON text
WRITE-CODEPOINT.
    IF f-uni = 1 AND (f-lt = 1 OR NOT (cp = 8232 OR cp = 8233))
        CALL "out_bytes" USING g-heap(bp:nb) nb
    ELSE
        IF cp >= 65536
            COMPUTE cp2 = cp - 65536
            DIVIDE cp2 BY 1024 GIVING q1 REMAINDER r1
            COMPUTE hv = 55296 + q1
            PERFORM WRITE-U4
            COMPUTE lv = 56320 + r1
            MOVE lv TO hv
            PERFORM WRITE-U4
        ELSE
            MOVE cp TO hv
            PERFORM WRITE-U4
        END-IF
    END-IF.

UTF8-BAD.
    MOVE 5 TO jx-err
    MOVE 1 TO jx-fail.

*> hv (0 to 65535) as \uxxxx, lowercase hex
WRITE-U4.
    MOVE hv TO x4
    PERFORM VARYING k FROM 4 BY -1 UNTIL k < 1
        DIVIDE x4 BY 16 GIVING x5 REMAINDER dig
        MOVE x5 TO x4
        MOVE hexd(dig + 1:1) TO hx(k:1)
    END-PERFORM
    PERFORM WRITE-HEX-ESC.

*> hx (4 hex digits) as \uhhhh
WRITE-HEX-ESC.
    MOVE bs-ch TO ubuf(1:1)
    MOVE "u" TO ubuf(2:1)
    MOVE hx TO ubuf(3:4)
    CALL "out_bytes" USING ubuf six-n.

END PROGRAM jsn_string.

*> jsn_value cell lvl: writes one value; lvl is the number of containers it is
*> inside. Recursive: everything that lives across a call is in LOCAL-STORAGE,
*> and LINKAGE is copied first. Sets jx-fail (and jx-err) on a failure.
IDENTIFICATION DIVISION.
PROGRAM-ID. jsn_value IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "json.cpy".
01 inf-bits  BINARY-DOUBLE UNSIGNED VALUE 9218868437227405312.
01 ninf-bits BINARY-DOUBLE UNSIGNED VALUE 18442240474082181120.
01 short-p   BINARY-LONG VALUE -1.
01 one-n     BINARY-LONG VALUE 1.
01 zero-n    BINARY-LONG VALUE 0.
01 six-n     BINARY-LONG VALUE 6.
01 mask-pretty BINARY-LONG VALUE 128.
01 mask-fobj   BINARY-LONG VALUE 16.
01 mask-pzf    BINARY-LONG VALUE 1024.
01 q-ch      PIC X VALUE x"22".
01 open-sq   PIC X VALUE "[".
01 close-sq  PIC X VALUE "]".
01 open-cu   PIC X VALUE "{".
01 close-cu  PIC X VALUE "}".
01 colon-ch  PIC X VALUE ":".
01 comma-ch  PIC X VALUE ",".
01 sp-ch     PIC X VALUE " ".
01 nl-ch     PIC X VALUE x"0A".
01 spaces-buf PIC X(2048) VALUE SPACES.
01 cmp-res   BINARY-LONG.
01 dots      BINARY-LONG.
01 bits      BINARY-DOUBLE UNSIGNED.
01 bits-s    REDEFINES bits BINARY-DOUBLE SIGNED.
LOCAL-STORAGE SECTION.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 d.
   05 d-t BINARY-LONG.
   05 d-h BINARY-LONG.
   05 d-i BINARY-DOUBLE SIGNED.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 lvl       BINARY-LONG.
01 nxt       BINARY-LONG.
01 ilv       BINARY-LONG.
01 ind       BINARY-LONG.
01 stkey     BINARY-LONG.
01 h         BINARY-LONG.
01 i         BINARY-LONG.
01 j         BINARY-LONG.
01 slot      BINARY-LONG.
01 cnt       BINARY-LONG.
01 is-list   BINARY-LONG.
01 wnt       BINARY-LONG.
01 props     BINARY-LONG.
01 vis       BINARY-LONG.
01 pretty    BINARY-LONG.
01 fobj      BINARY-LONG.
01 pzf       BINARY-LONG.
01 ed        PIC -(20)9.
01 num-buf   PIC X(800).
01 num-len   BINARY-LONG.
01 coff BINARY-LONG.
01 clen BINARY-LONG.
01 onm  PIC X(16).
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==p==.
01 p-lvl BINARY-LONG.
PROCEDURE DIVISION USING p p-lvl.
    IF jx-fail = 1 GOBACK END-IF
    MOVE p-lvl TO lvl
    MOVE p-t TO v-t
    MOVE p-h TO v-h
    MOVE p-i TO v-i
    IF v-t = T-REF
        CALL "val_deref" USING v d
        MOVE d-t TO v-t
        MOVE d-h TO v-h
        MOVE d-i TO v-i
    END-IF
    CALL "jsn_has" USING jx-flags mask-pretty pretty
    CALL "jsn_has" USING jx-flags mask-fobj fobj
    CALL "jsn_has" USING jx-flags mask-pzf pzf
    EVALUATE v-t
        WHEN T-NULL
            CALL "out_text" USING "null\"
        WHEN T-TRUE
            CALL "out_text" USING "true\"
        WHEN T-FALSE
            CALL "out_text" USING "false\"
        WHEN T-INT
            MOVE v-i TO ed
            PERFORM NUM-TRIM
            CALL "out_bytes" USING num-buf num-len
        WHEN T-FLOAT
            PERFORM FLOAT-OUT
        WHEN T-STRING
            CALL "jsn_string" USING v
        WHEN T-ARRAY
            PERFORM ARRAY-OUT
        WHEN T-UOBJ
            PERFORM OBJ-OUT
        WHEN T-RES
            MOVE 8 TO jx-err
            MOVE 1 TO jx-fail
        WHEN OTHER
            CALL "unsupported" USING "json_encode of this type\"
    END-EVALUATE
    GOBACK.

*> a float: NAN and INF fail; otherwise the shortest form, e lowercase
FLOAT-OUT.
    MOVE v-i TO bits-s
    CALL "fp_cmp" USING bits bits cmp-res
    IF cmp-res = 2
        PERFORM FLOAT-BAD
    ELSE
        CALL "fp_cmp" USING bits inf-bits cmp-res
        IF cmp-res = 0
            PERFORM FLOAT-BAD
        END-IF
        CALL "fp_cmp" USING bits ninf-bits cmp-res
        IF cmp-res = 0
            PERFORM FLOAT-BAD
        END-IF
    END-IF
    IF jx-fail = 0
        CALL "fp_format" USING bits short-p num-buf num-len
        INSPECT num-buf(1:num-len) REPLACING ALL "E" BY "e"
        IF pzf = 1
            MOVE 0 TO dots
            INSPECT num-buf(1:num-len) TALLYING dots FOR ALL "."
            IF dots = 0
                MOVE ".0" TO num-buf(num-len + 1:2)
                ADD 2 TO num-len
            END-IF
        END-IF
        CALL "out_bytes" USING num-buf num-len
    END-IF.

FLOAT-BAD.
    MOVE 7 TO jx-err
    MOVE 1 TO jx-fail.

*> the container with ancestor key stkey: the recursion and depth checks, then
*> it is pushed on the ancestor stack; nxt is the level of its elements
ENTER-CONTAINER.
    COMPUTE nxt = lvl + 1
    PERFORM VARYING j FROM 1 BY 1 UNTIL j > jx-sp OR jx-fail = 1
        IF jx-stk(j) = stkey
            MOVE 6 TO jx-err
            MOVE 1 TO jx-fail
        END-IF
    END-PERFORM
    IF jx-fail = 0 AND nxt > jx-maxd
        MOVE 1 TO jx-err
        MOVE 1 TO jx-fail
    END-IF
    IF jx-fail = 0
        ADD 1 TO jx-sp
        MOVE stkey TO jx-stk(jx-sp)
    END-IF.

LEAVE-CONTAINER.
    SUBTRACT 1 FROM jx-sp.

*> a new line and indentation for the level ilv (pretty print only)
NEWLINE-INDENT.
    IF pretty = 1
        CALL "out_bytes" USING nl-ch one-n
        COMPUTE ind = ilv * 4
        IF ind > 0
            CALL "out_bytes" USING spaces-buf(1:ind) ind
        END-IF
    END-IF.

*> the key kv (int or string) as a quoted JSON string, then the colon
KEY-OUT.
    IF kv-t = T-STRING
        CALL "jsn_string" USING kv
    ELSE
        CALL "out_bytes" USING q-ch one-n
        MOVE kv-i TO ed
        PERFORM NUM-TRIM
        CALL "out_bytes" USING num-buf num-len
        CALL "out_bytes" USING q-ch one-n
    END-IF
    CALL "out_bytes" USING colon-ch one-n
    IF pretty = 1
        CALL "out_bytes" USING sp-ch one-n
    END-IF.

ARRAY-OUT.
    MOVE v-h TO h
    COMPUTE stkey = h * 2
    PERFORM ENTER-CONTAINER
    IF jx-fail = 0
        MOVE 1 TO is-list
        IF fobj = 1
            MOVE 0 TO is-list
        END-IF
        MOVE 0 TO wnt
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR is-list = 0
            COMPUTE slot = a-base(h) + i
            IF e-kt(slot) NOT = 0
                CALL "arr_key" USING slot kv
                IF kv-t NOT = T-INT OR kv-i NOT = wnt
                    MOVE 0 TO is-list
                END-IF
                ADD 1 TO wnt
            END-IF
        END-PERFORM
        IF is-list = 1
            CALL "out_bytes" USING open-sq one-n
        ELSE
            CALL "out_bytes" USING open-cu one-n
        END-IF
        MOVE 0 TO cnt
        PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR jx-fail = 1
            COMPUTE slot = a-base(h) + i
            IF e-kt(slot) NOT = 0
                IF cnt > 0
                    CALL "out_bytes" USING comma-ch one-n
                END-IF
                ADD 1 TO cnt
                MOVE nxt TO ilv
                PERFORM NEWLINE-INDENT
                IF is-list = 0
                    CALL "arr_key" USING slot kv
                    PERFORM KEY-OUT
                END-IF
                CALL "jsn_value" USING e-val(slot) nxt
            END-IF
        END-PERFORM
        IF cnt > 0
            MOVE lvl TO ilv
            PERFORM NEWLINE-INDENT
        END-IF
        IF is-list = 1
            CALL "out_bytes" USING close-sq one-n
        ELSE
            CALL "out_bytes" USING close-cu one-n
        END-IF
        PERFORM LEAVE-CONTAINER
    END-IF.

*> a user class instance or stdClass: its public properties as an object
OBJ-OUT.
    MOVE v-h TO h
    IF uo-cls(h) = CLS-DATETIME
        CALL "unsupported" USING "json_encode of a DateTime\"
    END-IF
    COMPUTE stkey = h * 2 + 1
    PERFORM ENTER-CONTAINER
    IF jx-fail = 0
        MOVE uo-props(h) TO props
        CALL "out_bytes" USING open-cu one-n
        MOVE 0 TO cnt
        IF props NOT = 0
            PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(props) OR jx-fail = 1
                COMPUTE slot = a-base(props) + i
                IF e-kt(slot) NOT = 0
                    CALL "arr_key" USING slot kv
                    CALL "prop_unmangle" USING kv onm vis coff clen
                    IF e-t(slot) = T-UNDEF MOVE 2 TO vis END-IF
                    IF vis = 1
                        IF cnt > 0
                            CALL "out_bytes" USING comma-ch one-n
                        END-IF
                        ADD 1 TO cnt
                        MOVE nxt TO ilv
                        PERFORM NEWLINE-INDENT
                        PERFORM KEY-OUT
                        CALL "jsn_value" USING e-val(slot) nxt
                    END-IF
                END-IF
            END-PERFORM
        END-IF
        IF cnt > 0
            MOVE lvl TO ilv
            PERFORM NEWLINE-INDENT
        END-IF
        CALL "out_bytes" USING close-cu one-n
        PERFORM LEAVE-CONTAINER
    END-IF.

*> ed (edited number) -> num-buf(1:num-len), without leading blanks
NUM-TRIM.
    MOVE FUNCTION TRIM(ed) TO num-buf
    MOVE 0 TO num-len
    INSPECT num-buf TALLYING num-len FOR CHARACTERS BEFORE INITIAL SPACE.

END PROGRAM jsn_value.

*> json_encode(value, flags, depth)
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_json_encode.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "json.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n  BINARY-LONG VALUE 0.
01 ok      BINARY-LONG.
01 flags   BINARY-DOUBLE SIGNED.
01 maxd    BINARY-DOUBLE SIGNED.
01 fl-s    BINARY-LONG.
01 bad     BINARY-LONG.
01 mask-numeric BINARY-LONG VALUE 32.
01 mask-partial BINARY-LONG VALUE 512.
01 mask-ign     BINARY-LONG VALUE 1048576.
01 mask-subst   BINARY-LONG VALUE 2097152.
01 mask-throw   BINARY-LONG VALUE 4194304.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n three-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    MOVE 0 TO flags
    IF BI-ARGC >= 2
        CALL "bi_int" USING BI-CALL two-n flags
    END-IF
    MOVE 512 TO maxd
    IF BI-ARGC >= 3
        CALL "bi_int" USING BI-CALL three-n maxd
    END-IF
    IF maxd < 1 OR maxd > 512
        CALL "unsupported" USING "json_encode with this depth\"
    END-IF
    MOVE flags TO fl-s
    CALL "jsn_has" USING fl-s mask-numeric bad
    IF bad = 1
        CALL "unsupported" USING "json_encode with JSON_NUMERIC_CHECK\"
    END-IF
    CALL "jsn_has" USING fl-s mask-partial bad
    IF bad = 1
        CALL "unsupported" USING "json_encode with JSON_PARTIAL_OUTPUT_ON_ERROR\"
    END-IF
    CALL "jsn_has" USING fl-s mask-ign bad
    IF bad = 1
        CALL "unsupported" USING "json_encode with JSON_INVALID_UTF8_IGNORE\"
    END-IF
    CALL "jsn_has" USING fl-s mask-subst bad
    IF bad = 1
        CALL "unsupported" USING "json_encode with JSON_INVALID_UTF8_SUBSTITUTE\"
    END-IF
    CALL "jsn_has" USING fl-s mask-throw bad
    IF bad = 1
        CALL "unsupported" USING "json_encode with JSON_THROW_ON_ERROR\"
    END-IF
    MOVE 0 TO jx-err
    MOVE 0 TO jx-fail
    MOVE 0 TO jx-sp
    MOVE fl-s TO jx-flags
    MOVE maxd TO jx-maxd
    CALL "ob_push"
    CALL "jsn_value" USING v zero-n
    CALL "ob_pop_string" USING res
    IF jx-fail = 1
        MOVE T-FALSE TO R-T
        MOVE 0 TO R-H R-I
    ELSE
        MOVE res-t TO R-T
        MOVE res-h TO R-H
        MOVE res-i TO R-I
    END-IF
    GOBACK.
END PROGRAM bi_json_encode.
