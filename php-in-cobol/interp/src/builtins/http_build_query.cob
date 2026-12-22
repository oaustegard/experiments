>>SOURCE FORMAT IS FREE
*> http_build_query(data [, numeric_prefix, arg_separator, encoding_type]).
*> hbq_walk h name: one level of the array h, whose own (encoded) name is the
*> string cell name. The query is collected in the output buffer.
IDENTIFICATION DIVISION.
PROGRAM-ID. hbq_walk IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 hbq-state EXTERNAL.
   05 hq-count BINARY-LONG.
   05 hq-raw   BINARY-LONG.
   05 hq-depth BINARY-LONG.
   05 hq-pre.
      10 hq-pre-t BINARY-LONG.
      10 hq-pre-h BINARY-LONG.
      10 hq-pre-i BINARY-DOUBLE SIGNED.
   05 hq-sep.
      10 hq-sep-t BINARY-LONG.
      10 hq-sep-h BINARY-LONG.
      10 hq-sep-i BINARY-DOUBLE SIGNED.
01 ed    PIC -(19)9.
01 num   PIC X(24).
01 nl    BINARY-LONG.
01 o     BINARY-LONG.
01 amp   PIC X VALUE "&".
01 eq-c  PIC X VALUE "=".
01 one-n BINARY-LONG VALUE 1.
01 three-n BINARY-LONG VALUE 3.
01 open-b  PIC XXX VALUE "%5B".
01 close-b PIC XXX VALUE "%5D".
LOCAL-STORAGE SECTION.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 h     BINARY-LONG.
01 sub-h BINARY-LONG.
01 kv.
   05 kv-t BINARY-LONG.
   05 kv-h BINARY-LONG.
   05 kv-i BINARY-DOUBLE SIGNED.
01 v.
   05 v-t BINARY-LONG.
   05 v-h BINARY-LONG.
   05 v-i BINARY-DOUBLE SIGNED.
01 full-n.
   05 full-t BINARY-LONG.
   05 full-h BINARY-LONG.
   05 full-i BINARY-DOUBLE SIGNED.
01 top-f BINARY-LONG.
01 is-prop BINARY-LONG.
LINKAGE SECTION.
01 p-h BINARY-LONG.
COPY "cell.cpy" REPLACING ==:X:== BY ==p-name==.
01 p-prop BINARY-LONG.
PROCEDURE DIVISION USING p-h p-name p-prop.
    MOVE p-h TO h
    MOVE p-prop TO is-prop
    MOVE 0 TO top-f
    IF p-name-t = T-NULL MOVE 1 TO top-f END-IF
    IF hq-depth > 64 GOBACK END-IF
    ADD 1 TO hq-depth
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h) OR g-halt NOT = 0
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0
            PERFORM ONE-ENTRY
        END-IF
    END-PERFORM
    SUBTRACT 1 FROM hq-depth
    GOBACK.

ONE-ENTRY.
    CALL "val_deref" USING e-val(slot) v
    CALL "arr_key" USING slot kv
    *> private and protected properties are left out
    IF is-prop = 1 AND kv-t = T-STRING AND kv-i > 0
        IF g-heap(kv-h:1) = x"00"
            EXIT PARAGRAPH
        END-IF
    END-IF
    IF v-t = T-NULL OR v-t = T-UNDEF OR v-t = T-RES
        EXIT PARAGRAPH
    END-IF
    *> the encoded name of this entry, built at the heap top
    MOVE g-htop TO o
    IF top-f = 0
        IF p-name-i > 0
            MOVE g-heap(p-name-h:p-name-i) TO g-heap(g-htop:p-name-i)
            ADD p-name-i TO g-htop
        END-IF
        MOVE open-b TO g-heap(g-htop:3)
        ADD 3 TO g-htop
    END-IF
    IF kv-t = T-STRING
        CALL "url_encode_raw" USING kv hq-raw
    ELSE
        IF top-f = 1 AND hq-pre-i > 0
            MOVE g-heap(hq-pre-h:hq-pre-i) TO g-heap(g-htop:hq-pre-i)
            ADD hq-pre-i TO g-htop
        END-IF
        MOVE kv-i TO ed
        MOVE FUNCTION TRIM(ed) TO num
        MOVE 0 TO nl
        INSPECT num TALLYING nl FOR CHARACTERS BEFORE INITIAL SPACE
        MOVE num(1:nl) TO g-heap(g-htop:nl)
        ADD nl TO g-htop
    END-IF
    IF top-f = 0
        MOVE close-b TO g-heap(g-htop:3)
        ADD 3 TO g-htop
    END-IF
    MOVE T-STRING TO full-t
    MOVE o TO full-h
    COMPUTE full-i = g-htop - o
    EVALUATE v-t
        WHEN T-ARRAY
            MOVE v-h TO sub-h
            MOVE 0 TO is-prop
            CALL "hbq_walk" USING sub-h full-n is-prop
            MOVE p-prop TO is-prop
        WHEN T-UOBJ
            MOVE uo-props(v-h) TO sub-h
            IF sub-h NOT = 0
                MOVE 1 TO is-prop
                CALL "hbq_walk" USING sub-h full-n is-prop
                MOVE p-prop TO is-prop
            END-IF
        WHEN OTHER
            EVALUATE v-t
                WHEN T-TRUE MOVE T-INT TO v-t MOVE 1 TO v-i
                WHEN T-FALSE MOVE T-INT TO v-t MOVE 0 TO v-i
            END-EVALUATE
            IF v-t NOT = T-STRING
                CALL "val_str" USING v v
            END-IF
            IF hq-count > 0 AND hq-sep-i > 0
                CALL "out_bytes" USING g-heap(hq-sep-h:hq-sep-i) hq-sep-i
            END-IF
            ADD 1 TO hq-count
            MOVE full-i TO nl
            CALL "out_bytes" USING g-heap(full-h:nl) nl
            CALL "out_bytes" USING eq-c one-n
            MOVE g-htop TO o
            CALL "url_encode_raw" USING v hq-raw
            COMPUTE nl = g-htop - o
            IF nl > 0
                CALL "out_bytes" USING g-heap(o:nl) nl
            END-IF
    END-EVALUATE.
END PROGRAM hbq_walk.

*> http_build_query
IDENTIFICATION DIVISION.
PROGRAM-ID. bi_http_build_query.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 min-n BINARY-LONG VALUE 1.
01 max-n BINARY-LONG VALUE 4.
01 ok    BINARY-LONG.
01 one-n BINARY-LONG VALUE 1.
01 two-n BINARY-LONG VALUE 2.
01 three-n BINARY-LONG VALUE 3.
01 four-n BINARY-LONG VALUE 4.
COPY "cell.cpy" REPLACING ==:X:== BY ==a==.
COPY "cell.cpy" REPLACING ==:X:== BY ==res==.
COPY "cell.cpy" REPLACING ==:X:== BY ==none==.
01 hbq-state EXTERNAL.
   05 hq-count BINARY-LONG.
   05 hq-raw   BINARY-LONG.
   05 hq-depth BINARY-LONG.
   05 hq-pre.
      10 hq-pre-t BINARY-LONG.
      10 hq-pre-h BINARY-LONG.
      10 hq-pre-i BINARY-DOUBLE SIGNED.
   05 hq-sep.
      10 hq-sep-t BINARY-LONG.
      10 hq-sep-h BINARY-LONG.
      10 hq-sep-i BINARY-DOUBLE SIGNED.
01 enc  BINARY-DOUBLE SIGNED.
01 h    BINARY-LONG.
01 is-prop BINARY-LONG.
01 amp  PIC X VALUE "&".

LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL min-n max-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n a
    MOVE 0 TO is-prop h
    EVALUATE a-t
        WHEN T-ARRAY MOVE a-h TO h
        WHEN T-UOBJ
            MOVE uo-props(a-h) TO h
            MOVE 1 TO is-prop
        WHEN OTHER
            CALL "rt_throw" USING "TypeError\" "http_build_query(): Argument #1 ($data) must be of type array\"
            GOBACK
    END-EVALUATE
    MOVE T-STRING TO hq-pre-t hq-sep-t
    MOVE 0 TO hq-pre-i hq-sep-i hq-count hq-depth
    MOVE 1 TO hq-pre-h
    IF BI-ARGC >= 2
        CALL "bi_str" USING BI-CALL two-n hq-pre
    END-IF
    CALL "str_make" USING amp one-n hq-sep
    IF BI-ARGC >= 3
        CALL "bi_arg" USING BI-CALL three-n none
        IF none-t NOT = T-NULL
            CALL "bi_str" USING BI-CALL three-n hq-sep
        END-IF
    END-IF
    MOVE 1 TO enc
    IF BI-ARGC >= 4
        CALL "bi_int" USING BI-CALL four-n enc
    END-IF
    MOVE 0 TO hq-raw
    IF enc = 2 MOVE 1 TO hq-raw END-IF
    MOVE T-NULL TO none-t
    CALL "ob_push"
    IF h NOT = 0
        CALL "hbq_walk" USING h none is-prop
    END-IF
    CALL "ob_pop_string" USING res
    MOVE res-t TO R-T
    MOVE res-h TO R-H
    MOVE res-i TO R-I
    GOBACK.
END PROGRAM bi_http_build_query.
