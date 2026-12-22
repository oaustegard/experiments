>>SOURCE FORMAT IS FREE
*> preg_match, preg_match_all, preg_grep, preg_quote, preg_last_error(_msg),
*> the PREG_* constants and what the preg functions share. The engine is in
*> preg_compile.cob and preg_exec.cob.
*> A __toString method or an error handler can run under any of these, so
*> they are recursive, and a match's captures (RX-RUN, shared) are read
*> before any PHP code runs.

*> pcre_str BI-CALL n parameter(16) function(32) out ok: argument n as a string
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_str IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
01 msg PIC X(200).
01 ed  PIC Z9.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-n     BINARY-LONG.
01 p-param PIC X(16).
01 p-fname PIC X(32).
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
01 p-ok    BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-n p-param p-fname p-out p-ok.
    MOVE 1 TO p-ok
    CALL "bi_arg" USING BI-CALL p-n p-out
    IF p-out-t = T-ARRAY
        MOVE 0 TO p-ok
        MOVE p-n TO ed
        MOVE SPACES TO msg
        STRING FUNCTION TRIM(p-fname) "(): Argument #" FUNCTION TRIM(ed)
               " ($" FUNCTION TRIM(p-param) ") must be of type string, array given\"
            DELIMITED BY SIZE INTO msg
        CALL "rt_throw" USING "TypeError\" msg
        GOBACK
    END-IF
    IF p-out-t NOT = T-STRING
        CALL "val_str" USING p-out p-out
    END-IF
    IF g-halt NOT = 0 MOVE 0 TO p-ok END-IF
    GOBACK.
END PROGRAM pcre_str.

*> pcre_utf8 heap-offset length ok: is the string well-formed UTF-8?
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_utf8.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 bx PIC X.
01 bn REDEFINES bx BINARY-CHAR UNSIGNED.
01 i    BINARY-LONG.
01 e    BINARY-LONG.
01 n    BINARY-LONG.
01 lo   BINARY-LONG.
01 hi   BINARY-LONG.
LINKAGE SECTION.
01 p-h  BINARY-LONG.
01 p-l  BINARY-LONG.
01 p-ok BINARY-LONG.
PROCEDURE DIVISION USING p-h p-l p-ok.
    MOVE 1 TO p-ok
    COMPUTE e = p-h + p-l
    MOVE p-h TO i
    PERFORM UNTIL i >= e
        MOVE g-heap(i:1) TO bx
        ADD 1 TO i
        IF bn >= 128
            MOVE 128 TO lo
            MOVE 191 TO hi
            EVALUATE TRUE
                WHEN bn >= 194 AND bn <= 223 MOVE 1 TO n
                WHEN bn = 224 MOVE 2 TO n MOVE 160 TO lo
                WHEN bn = 237 MOVE 2 TO n MOVE 159 TO hi
                WHEN bn >= 225 AND bn <= 239 MOVE 2 TO n
                WHEN bn = 240 MOVE 3 TO n MOVE 144 TO lo
                WHEN bn >= 241 AND bn <= 243 MOVE 3 TO n
                WHEN bn = 244 MOVE 3 TO n MOVE 143 TO hi
                WHEN OTHER MOVE 0 TO p-ok GOBACK
            END-EVALUATE
            PERFORM n TIMES
                IF i >= e MOVE 0 TO p-ok GOBACK END-IF
                MOVE g-heap(i:1) TO bx
                IF bn < lo OR bn > hi MOVE 0 TO p-ok GOBACK END-IF
                MOVE 128 TO lo
                MOVE 191 TO hi
                ADD 1 TO i
            END-PERFORM
        END-IF
    END-PERFORM
    GOBACK.
END PROGRAM pcre_utf8.

*> pcre_begin slot subject offset ok: may a search of this subject start at
*> this byte offset? (a "u" pattern needs UTF-8, from a character's start)
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_begin.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
01 l  BINARY-LONG.
01 bx PIC X.
01 bn REDEFINES bx BINARY-CHAR UNSIGNED.
LINKAGE SECTION.
01 p-slot BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-s==.
01 p-off  BINARY-LONG.
01 p-ok   BINARY-LONG.
PROCEDURE DIVISION USING p-slot p-s p-off p-ok.
    MOVE 1 TO p-ok
    IF pt-utf(p-slot) = 0 GOBACK END-IF
    MOVE p-s-i TO l
    CALL "pcre_utf8" USING p-s-h l p-ok
    IF p-ok = 0
        MOVE 4 TO rx-error
        GOBACK
    END-IF
    IF p-off > 0 AND p-off < l
        MOVE g-heap(p-s-h + p-off:1) TO bx
        IF bn >= 128 AND bn < 192
            MOVE 0 TO p-ok
            MOVE 5 TO rx-error
        END-IF
    END-IF
    GOBACK.
END PROGRAM pcre_begin.

*> pcre_search slot subject offset notempty: run the matcher (answer in RX-RUN)
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_search.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
01 n  BINARY-LONG.
01 bx PIC X.
01 bn REDEFINES bx BINARY-CHAR UNSIGNED.
LINKAGE SECTION.
01 p-slot BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-s==.
01 p-off  BINARY-LONG.
01 p-ne   BINARY-LONG.
PROCEDURE DIVISION USING p-slot p-s p-off p-ne.
    MOVE p-slot TO rr-pat
    MOVE p-s-h TO rr-sh
    MOVE p-s-i TO rr-sl
    MOVE p-off TO rr-start
    MOVE p-ne TO rr-notempty
    CALL "pcre_exec"
    *> nothing after an empty match: as PHP does, step over one character
    *> and search again
    IF rr-found = 0 AND p-ne = 1 AND p-off < p-s-i
        COMPUTE n = p-off + 1
        IF pt-utf(p-slot) = 1
            PERFORM UNTIL n >= p-s-i
                MOVE g-heap(p-s-h + n:1) TO bx
                IF bn < 128 OR bn >= 192 EXIT PERFORM END-IF
                ADD 1 TO n
            END-PERFORM
        END-IF
        MOVE n TO rr-start
        MOVE 0 TO rr-notempty
        CALL "pcre_exec"
    END-IF
    GOBACK.
END PROGRAM pcre_search.

*> pcre_value group flags cell: what $matches holds for a group of the match
*> in RX-RUN (flags: PREG_OFFSET_CAPTURE 256, PREG_UNMATCHED_AS_NULL 512)
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_value.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
01 s   BINARY-LONG.
01 e   BINARY-LONG.
01 h   BINARY-LONG.
01 st  BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==o==.
LINKAGE SECTION.
01 p-g     BINARY-LONG.
01 p-flags BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
PROCEDURE DIVISION USING p-g p-flags p-out.
    MOVE rr-ov(2 * p-g + 1) TO s
    MOVE rr-ov(2 * p-g + 2) TO e
    MOVE T-STRING TO v-t
    IF s < 0 OR e < 0
        MOVE -1 TO s
        MOVE rr-sh TO v-h
        MOVE 0 TO v-i
        IF FUNCTION MOD(FUNCTION INTEGER(p-flags / 512), 2) = 1
            MOVE T-NULL TO v-t
            MOVE 0 TO v-h
        END-IF
    ELSE
        COMPUTE v-h = rr-sh + s
        COMPUTE v-i = e - s
        IF e < s MOVE 0 TO v-i END-IF
    END-IF
    IF FUNCTION MOD(FUNCTION INTEGER(p-flags / 256), 2) = 0
        MOVE v TO p-out
        GOBACK
    END-IF
    CALL "arr_alloc" USING h
    CALL "arr_append" USING h v st
    MOVE T-INT TO o-t
    MOVE 0 TO o-h
    MOVE s TO o-i
    CALL "arr_append" USING h o st
    MOVE T-ARRAY TO p-out-t
    MOVE h TO p-out-h
    MOVE 0 TO p-out-i
    GOBACK.
END PROGRAM pcre_value.

*> pcre_key slot group handle value: store a group's value in a match array,
*> under its name too when it has one
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_key.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "preg.cpy".
01 i BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
LINKAGE SECTION.
01 p-slot BINARY-LONG.
01 p-g    BINARY-LONG.
01 p-h    BINARY-LONG.
01 p-v    PIC X(16).
PROCEDURE DIVISION USING p-slot p-g p-h p-v.
    PERFORM VARYING i FROM pt-name(p-slot) BY 1
            UNTIL i >= pt-name(p-slot) + pt-nnames(p-slot)
        IF nm-group(i) = p-g
            MOVE T-STRING TO k-t
            MOVE nm-h(i) TO k-h
            MOVE nm-l(i) TO k-i
            CALL "arr_set" USING p-h k p-v
            CALL "arr_share" USING p-v
        END-IF
    END-PERFORM
    MOVE T-INT TO k-t
    MOVE 0 TO k-h
    MOVE p-g TO k-i
    CALL "arr_set" USING p-h k p-v
    GOBACK.
END PROGRAM pcre_key.

*> pcre_groups slot flags handle: a new array of the match in RX-RUN, as
*> preg_match fills $matches: trailing groups that did not match are left out
*> unless PREG_UNMATCHED_AS_NULL
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_groups.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "preg.cpy".
01 g BINARY-LONG.
01 n BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
LINKAGE SECTION.
01 p-slot  BINARY-LONG.
01 p-flags BINARY-LONG.
01 p-h     BINARY-LONG.
PROCEDURE DIVISION USING p-slot p-flags p-h.
    CALL "arr_alloc" USING p-h
    MOVE rr-count TO n
    IF FUNCTION MOD(FUNCTION INTEGER(p-flags / 512), 2) = 1
        COMPUTE n = pt-ncap(p-slot) + 1
    END-IF
    PERFORM VARYING g FROM 0 BY 1 UNTIL g >= n
        CALL "pcre_value" USING g p-flags v
        CALL "pcre_key" USING p-slot g p-h v
    END-PERFORM
    GOBACK.
END PROGRAM pcre_groups.

*> pcre_setref BI-CALL n cell: store into by-reference argument n
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_setref.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 i BINARY-LONG.
01 b BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-n BINARY-LONG.
01 p-v PIC X(16).
PROCEDURE DIVISION USING BI-CALL p-n p-v.
    IF p-n > BI-ARGC GOBACK END-IF
    COMPUTE i = BI-BASE + p-n - 1
    IF sk-t(i) = T-REF
        MOVE sk-h(i) TO b
        MOVE p-v TO g-box(b)
    END-IF
    GOBACK.
END PROGRAM pcre_setref.

*> ---- preg_match and preg_match_all ---------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_match IS RECURSIVE.
DATA DIVISION.
LOCAL-STORAGE SECTION.
01 global-n BINARY-LONG VALUE 0.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    CALL "pcre_match" USING BI-CALL global-n
    GOBACK.
END PROGRAM bi_preg_match.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_match_all IS RECURSIVE.
DATA DIVISION.
LOCAL-STORAGE SECTION.
01 global-n BINARY-LONG VALUE 1.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    CALL "pcre_match" USING BI-CALL global-n
    GOBACK.
END PROGRAM bi_preg_match_all.

*> pcre_match BI-CALL global
IDENTIFICATION DIVISION.
PROGRAM-ID. pcre_match IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==pat==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 fname   PIC X(32).
01 p-pattern PIC X(16) VALUE "pattern".
01 p-subject PIC X(16) VALUE "subject".
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n  BINARY-LONG VALUE 4.
01 five-n  BINARY-LONG VALUE 5.
01 ok      BINARY-LONG.
01 flags   BINARY-LONG.
01 gflags  BINARY-LONG.
01 set-order BINARY-LONG.
01 iv      BINARY-DOUBLE SIGNED.
01 ofs     BINARY-LONG.
01 ne      BINARY-LONG.
01 slot    BINARY-LONG.
01 h       BINARY-LONG.
01 h2      BINARY-LONG.
01 st      BINARY-LONG.
01 g       BINARY-LONG.
01 ncap    BINARY-LONG.
01 nfound  BINARY-LONG.
01 lists   BINARY-LONG OCCURS 200 TIMES.
LINKAGE SECTION.
COPY "bicall.cpy".
01 p-global BINARY-LONG.
PROCEDURE DIVISION USING BI-CALL p-global.
    IF BI-MODE = 1
        MOVE 4 TO BI-REFMASK
        GOBACK
    END-IF
    IF p-global = 1
        MOVE "preg_match_all" TO fname
    ELSE
        MOVE "preg_match" TO fname
    END-IF
    CALL "bi_argc" USING BI-CALL two-n five-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO rx-error
    CALL "pcre_str" USING BI-CALL one-n p-pattern fname pat ok
    IF ok = 0 GOBACK END-IF
    CALL "pcre_str" USING BI-CALL two-n p-subject fname s ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO flags iv
    IF BI-ARGC >= 4
        CALL "bi_int" USING BI-CALL four-n iv
        MOVE iv TO flags
    END-IF
    MOVE 0 TO iv
    IF BI-ARGC >= 5
        CALL "bi_int" USING BI-CALL five-n iv
    END-IF
    MOVE T-FALSE TO R-T
    CALL "pcre_get" USING pat fname slot
    IF slot = 0 GOBACK END-IF
    CALL "arr_alloc" USING h
    MOVE T-ARRAY TO v-t
    MOVE h TO v-h
    MOVE 0 TO v-i
    CALL "pcre_setref" USING BI-CALL three-n v
    IF iv < 0
        ADD s-i TO iv
        IF iv < 0 MOVE 0 TO iv END-IF
    END-IF
    IF iv > s-i
        MOVE 1 TO rx-error
        GOBACK
    END-IF
    MOVE iv TO ofs
    CALL "pcre_begin" USING slot s ofs ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO ne nfound
    IF p-global = 0
        CALL "pcre_search" USING slot s ofs ne
        IF rr-found < 0 GOBACK END-IF
        IF rr-found = 1
            CALL "pcre_groups" USING slot flags h
            MOVE h TO v-h
            CALL "pcre_setref" USING BI-CALL three-n v
        END-IF
        MOVE T-INT TO R-T
        MOVE rr-found TO R-I
        GOBACK
    END-IF
    *> preg_match_all: PREG_SET_ORDER is 2, else PREG_PATTERN_ORDER
    COMPUTE set-order = FUNCTION MOD(FUNCTION INTEGER(flags / 2), 2)
    MOVE pt-ncap(slot) TO ncap
    IF set-order = 0
        PERFORM VARYING g FROM 0 BY 1 UNTIL g > ncap
            CALL "arr_alloc" USING lists(g + 1)
        END-PERFORM
    END-IF
    PERFORM UNTIL ofs > s-i
        CALL "pcre_search" USING slot s ofs ne
        IF rr-found NOT = 1 EXIT PERFORM END-IF
        ADD 1 TO nfound
        IF set-order = 1
            CALL "pcre_groups" USING slot flags h2
            MOVE T-ARRAY TO res-t
            MOVE h2 TO res-h
            MOVE 0 TO res-i
            CALL "arr_append" USING h res st
        ELSE
            PERFORM VARYING g FROM 0 BY 1 UNTIL g > ncap
                CALL "pcre_value" USING g flags res
                CALL "arr_append" USING lists(g + 1) res st
            END-PERFORM
        END-IF
        MOVE rr-ov(2) TO ofs
        MOVE 0 TO ne
        IF rr-ov(1) = rr-ov(2) MOVE 1 TO ne END-IF
    END-PERFORM
    IF set-order = 0
        PERFORM VARYING g FROM 0 BY 1 UNTIL g > ncap
            MOVE T-ARRAY TO res-t
            MOVE lists(g + 1) TO res-h
            MOVE 0 TO res-i
            CALL "pcre_key" USING slot g h res
        END-PERFORM
    END-IF
    IF rx-error = 0
        MOVE T-INT TO R-T
        MOVE nfound TO R-I
    END-IF
    GOBACK.
END PROGRAM pcre_match.

*> ---- preg_grep ------------------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_grep IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "preg.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==pat==.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
COPY "cell.cpy" REPLACING ==:X:== BY ==k==.
01 fname   PIC X(32) VALUE "preg_grep".
01 p-pattern PIC X(16) VALUE "pattern".
01 one-n   BINARY-LONG VALUE 1.
01 two-n   BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 zero-n  BINARY-LONG VALUE 0.
01 ok      BINARY-LONG.
01 iv      BINARY-DOUBLE SIGNED.
01 invert  BINARY-LONG.
01 slot    BINARY-LONG.
01 h       BINARY-LONG.
01 h2      BINARY-LONG.
01 i       BINARY-LONG.
01 e       BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL two-n three-n ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO rx-error
    CALL "pcre_str" USING BI-CALL one-n p-pattern fname pat ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_array_arg" USING BI-CALL two-n h ok
    IF ok = 0 GOBACK END-IF
    MOVE 0 TO iv
    IF BI-ARGC = 3
        CALL "bi_int" USING BI-CALL three-n iv
    END-IF
    COMPUTE invert = FUNCTION MOD(iv, 2)
    MOVE T-FALSE TO R-T
    CALL "pcre_get" USING pat fname slot
    IF slot = 0 GOBACK END-IF
    CALL "arr_alloc" USING h2
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR g-halt NOT = 0
        COMPUTE e = a-base(h) + i
        IF e-kt(e) NOT = 0
            CALL "val_deref" USING e-val(e) v
            MOVE v TO s
            IF s-t NOT = T-STRING
                CALL "val_str" USING s s
            END-IF
            *> a __toString may have used other patterns
            CALL "pcre_get" USING pat fname slot
            CALL "pcre_begin" USING slot s zero-n ok
            IF ok = 0 GOBACK END-IF
            CALL "pcre_search" USING slot s zero-n zero-n
            IF rr-found < 0 GOBACK END-IF
            IF rr-found NOT = invert
                CALL "arr_key" USING e k
                CALL "arr_share" USING v
                CALL "arr_set" USING h2 k v
            END-IF
        END-IF
    END-PERFORM
    MOVE T-ARRAY TO R-T
    MOVE h2 TO R-H
    MOVE 0 TO R-I
    GOBACK.
END PROGRAM bi_preg_grep.

*> ---- preg_quote -----------------------------------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_quote IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
LOCAL-STORAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==s==.
COPY "cell.cpy" REPLACING ==:X:== BY ==d==.
01 fname   PIC X(32) VALUE "preg_quote".
01 p-str   PIC X(16) VALUE "str".
01 p-delim PIC X(16) VALUE "delimiter".
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 ok    BINARY-LONG.
01 i     BINARY-LONG.
01 o     BINARY-LONG.
01 dc    BINARY-LONG.
01 bx PIC X.
01 bn REDEFINES bx BINARY-CHAR UNSIGNED.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n two-n ok
    IF ok = 0 GOBACK END-IF
    CALL "pcre_str" USING BI-CALL one-n p-str fname s ok
    IF ok = 0 GOBACK END-IF
    MOVE -1 TO dc
    IF BI-ARGC = 2
        CALL "bi_arg" USING BI-CALL two-n d
        IF d-t NOT = T-NULL
            CALL "pcre_str" USING BI-CALL two-n p-delim fname d ok
            IF ok = 0 GOBACK END-IF
            IF d-i > 0
                MOVE g-heap(d-h:1) TO bx
                MOVE bn TO dc
            END-IF
        END-IF
    END-IF
    IF g-htop + s-i * 4 > 201000000
        CALL "rt_fatal_msg" USING "Allowed memory size exhausted\"
        GOBACK
    END-IF
    MOVE g-htop TO o
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= s-i
        MOVE g-heap(s-h + i:1) TO bx
        EVALUATE TRUE
            WHEN bn = 0
                MOVE "\000" TO g-heap(g-htop:4)
                ADD 4 TO g-htop
            WHEN bn = dc
            WHEN bx = "." OR "\" OR "+" OR "*" OR "?" OR "[" OR "^" OR "]"
                 OR "$" OR "(" OR ")" OR "{" OR "}" OR "=" OR "!" OR "<"
                 OR ">" OR "|" OR ":" OR "-" OR "#"
                MOVE "\" TO g-heap(g-htop:1)
                MOVE bx TO g-heap(g-htop + 1:1)
                ADD 2 TO g-htop
            WHEN OTHER
                MOVE bx TO g-heap(g-htop:1)
                ADD 1 TO g-htop
        END-EVALUATE
    END-PERFORM
    MOVE T-STRING TO R-T
    MOVE o TO R-H
    COMPUTE R-I = g-htop - o
    GOBACK.
END PROGRAM bi_preg_quote.

*> ---- preg_last_error, preg_last_error_msg ----------------------------------
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_last_error.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "preg.cpy".
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    MOVE T-INT TO R-T
    MOVE rx-error TO R-I
    GOBACK.
END PROGRAM bi_preg_last_error.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_preg_last_error_msg.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "preg.cpy".
01 msg PIC X(80).
01 l   BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    EVALUATE rx-error
        WHEN 0 MOVE "No error" TO msg
        WHEN 1 MOVE "Internal error" TO msg
        WHEN 2 MOVE "Backtrack limit exhausted" TO msg
        WHEN 3 MOVE "Recursion limit exhausted" TO msg
        WHEN 4 MOVE "Malformed UTF-8 characters, possibly incorrectly encoded" TO msg
        WHEN 5 MOVE "The offset did not correspond to the beginning of a valid UTF-8 code point" TO msg
        WHEN 6 MOVE "JIT stack limit exhausted" TO msg
    END-EVALUATE
    COMPUTE l = FUNCTION LENGTH(FUNCTION TRIM(msg TRAILING))
    CALL "str_make" USING msg l BI-RESULT
    GOBACK.
END PROGRAM bi_preg_last_error_msg.

*> const_preg name(64) out found: the PREG_* constants, then the JSON_* ones
IDENTIFICATION DIVISION.
PROGRAM-ID. const_preg.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
LINKAGE SECTION.
01 p-name PIC X(64).
COPY "cell.cpy" REPLACING ==:X:== BY ==p-out==.
01 p-found BINARY-LONG.
PROCEDURE DIVISION USING p-name p-out p-found.
    MOVE 1 TO p-found
    MOVE T-INT TO p-out-t
    MOVE 0 TO p-out-h p-out-i
    EVALUATE p-name
        WHEN "PREG_PATTERN_ORDER" MOVE 1 TO p-out-i
        WHEN "PREG_SET_ORDER" MOVE 2 TO p-out-i
        WHEN "PREG_OFFSET_CAPTURE" MOVE 256 TO p-out-i
        WHEN "PREG_UNMATCHED_AS_NULL" MOVE 512 TO p-out-i
        WHEN "PREG_SPLIT_NO_EMPTY" MOVE 1 TO p-out-i
        WHEN "PREG_SPLIT_DELIM_CAPTURE" MOVE 2 TO p-out-i
        WHEN "PREG_SPLIT_OFFSET_CAPTURE" MOVE 4 TO p-out-i
        WHEN "PREG_GREP_INVERT" MOVE 1 TO p-out-i
        WHEN "PREG_NO_ERROR" MOVE 0 TO p-out-i
        WHEN "PREG_INTERNAL_ERROR" MOVE 1 TO p-out-i
        WHEN "PREG_BACKTRACK_LIMIT_ERROR" MOVE 2 TO p-out-i
        WHEN "PREG_RECURSION_LIMIT_ERROR" MOVE 3 TO p-out-i
        WHEN "PREG_BAD_UTF8_ERROR" MOVE 4 TO p-out-i
        WHEN "PREG_BAD_UTF8_OFFSET_ERROR" MOVE 5 TO p-out-i
        WHEN "PREG_JIT_STACKLIMIT_ERROR" MOVE 6 TO p-out-i
        WHEN OTHER
            CALL "const_json" USING p-name p-out p-found
    END-EVALUATE
    GOBACK.
END PROGRAM const_preg.
