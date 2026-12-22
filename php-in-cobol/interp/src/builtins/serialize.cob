>>SOURCE FORMAT IS FREE
*> serialize(): the text is captured with the output buffer, then returned.

*> ser_value cell: writes one value in serialize() format
IDENTIFICATION DIVISION.
PROGRAM-ID. ser_value IS RECURSIVE.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
01 ser-n  BINARY-LONG.
01 ed        PIC -(20)9.
01 num-buf   PIC X(800).
01 num-len   BINARY-LONG.
01 short-p   BINARY-LONG VALUE -1.
01 bits      BINARY-DOUBLE UNSIGNED.
01 bits-s    REDEFINES bits BINARY-DOUBLE SIGNED.
01 one-l     BINARY-LONG VALUE 1.
*> arrays being written, outermost first: an array already among them is a
*> cycle, written as null so the output stays finite
01 ser-depth BINARY-LONG VALUE 0.
01 ser-stack BINARY-LONG OCCURS 256 TIMES.
01 ser-j     BINARY-LONG.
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
01 h     BINARY-LONG.
01 i     BINARY-LONG.
01 slot  BINARY-LONG.
01 ser-c BINARY-LONG.
01 h2    BINARY-LONG.
LINKAGE SECTION.
COPY "cell.cpy" REPLACING ==:X:== BY ==cell==.
PROCEDURE DIVISION USING cell.
    MOVE cell-t TO v-t
    MOVE cell-h TO v-h
    MOVE cell-i TO v-i
    IF v-t = T-REF
        CALL "val_deref" USING v d
        MOVE d-t TO v-t
        MOVE d-h TO v-h
        MOVE d-i TO v-i
    END-IF
    EVALUATE v-t
        WHEN T-NULL
            CALL "out_text" USING "N;\"
        WHEN T-TRUE
            CALL "out_text" USING "b:1;\"
        WHEN T-FALSE
            CALL "out_text" USING "b:0;\"
        WHEN T-INT
            PERFORM INT-TEXT
            CALL "out_text" USING "i:\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING ";\"
        WHEN T-FLOAT
            MOVE v-i TO bits-s
            CALL "fp_format" USING bits short-p num-buf num-len
            CALL "out_text" USING "d:\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING ";\"
        WHEN T-STRING
            MOVE v-i TO ed
            PERFORM NUM-TRIM
            CALL "out_text" USING "s:\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING ':"\'
            IF v-i > 0
                CALL "out_str" USING v
            END-IF
            CALL "out_text" USING '";\'
        WHEN T-ARRAY
            MOVE v-h TO h
            PERFORM VARYING ser-j FROM 1 BY 1 UNTIL ser-j > ser-depth
                IF ser-stack(ser-j) = h
                    CALL "out_text" USING "N;\"
                    GOBACK
                END-IF
            END-PERFORM
            IF ser-depth >= 256
                CALL "out_text" USING "N;\"
                GOBACK
            END-IF
            ADD 1 TO ser-depth
            MOVE h TO ser-stack(ser-depth)
            MOVE a-n(h) TO ed
            PERFORM NUM-TRIM
            CALL "out_text" USING "a:\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING ":{\"
            PERFORM SER-ITEMS
            CALL "out_text" USING "}\"
            SUBTRACT 1 FROM ser-depth
        WHEN T-UOBJ
            *> user class instance or stdClass: O:len:"Class":count:{props}
            *> an object already being written is a cycle (stored as -(index+1))
            COMPUTE h = 0 - v-h - 1
            PERFORM VARYING ser-j FROM 1 BY 1 UNTIL ser-j > ser-depth
                IF ser-stack(ser-j) = h
                    CALL "out_text" USING "N;\"
                    GOBACK
                END-IF
            END-PERFORM
            IF ser-depth >= 256
                CALL "out_text" USING "N;\"
                GOBACK
            END-IF
            ADD 1 TO ser-depth
            MOVE h TO ser-stack(ser-depth)
            MOVE uo-cls(v-h) TO ser-c
            MOVE uc-nlen(ser-c) TO ed
            PERFORM NUM-TRIM
            CALL "out_text" USING "O:\"
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING ':"\'
            CALL "out_bytes" USING uc-name(ser-c)(1:uc-nlen(ser-c))
                uc-nlen(ser-c)
            CALL "out_text" USING '":\'
            *> a property that was unset is not written
            MOVE 0 TO ser-n
            IF uo-props(v-h) NOT = 0
                MOVE uo-props(v-h) TO h2
                PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h2)
                    COMPUTE slot = a-base(h2) + i
                    IF e-kt(slot) NOT = 0 AND e-t(slot) NOT = T-UNDEF
                        ADD 1 TO ser-n
                    END-IF
                END-PERFORM
            END-IF
            MOVE ser-n TO ed
            PERFORM NUM-TRIM
            CALL "out_bytes" USING num-buf num-len
            CALL "out_text" USING ":{\"
            IF uo-props(v-h) NOT = 0
                MOVE uo-props(v-h) TO h2
                PERFORM SER-ITEMS-H2
            END-IF
            CALL "out_text" USING "}\"
            SUBTRACT 1 FROM ser-depth
        WHEN OTHER
            CALL "unsupported" USING "serialize of an object\"
    END-EVALUATE
    GOBACK.

*> writes the elements of the array h (keys and values), for arrays
SER-ITEMS.
    PERFORM VARYING i FROM 0 BY 1 UNTIL i >= a-used(h)
        COMPUTE slot = a-base(h) + i
        IF e-kt(slot) NOT = 0 AND e-t(slot) NOT = T-UNDEF
            CALL "arr_key" USING slot kv
            IF kv-t = T-INT
                MOVE kv-i TO ed
                PERFORM NUM-TRIM
                CALL "out_text" USING "i:\"
                CALL "out_bytes" USING num-buf num-len
                CALL "out_text" USING ";\"
            ELSE
                MOVE kv-i TO ed
                PERFORM NUM-TRIM
                CALL "out_text" USING "s:\"
                CALL "out_bytes" USING num-buf num-len
                CALL "out_text" USING ':"\'
                IF kv-i > 0
                    CALL "out_str" USING kv
                END-IF
                CALL "out_text" USING '";\'
            END-IF
            CALL "ser_value" USING e-val(slot)
        END-IF
    END-PERFORM.

*> the same, for the property array h2 of an object
SER-ITEMS-H2.
    MOVE h2 TO h
    PERFORM SER-ITEMS.

INT-TEXT.
    MOVE v-i TO ed
    PERFORM NUM-TRIM.

*> ed (edited number) -> num-buf(1:num-len), without leading blanks
NUM-TRIM.
    MOVE FUNCTION TRIM(ed) TO num-buf
    MOVE 0 TO num-len
    INSPECT num-buf TALLYING num-len FOR CHARACTERS BEFORE INITIAL SPACE.

END PROGRAM ser_value.

IDENTIFICATION DIVISION.
PROGRAM-ID. bi_serialize.
DATA DIVISION.
WORKING-STORAGE SECTION.
COPY "defs.cpy".
COPY "state.cpy".
COPY "cell.cpy" REPLACING ==:X:== BY ==v==.
01 one-n BINARY-LONG VALUE 1.
01 ok    BINARY-LONG.
LINKAGE SECTION.
COPY "bicall.cpy".
PROCEDURE DIVISION USING BI-CALL.
    IF BI-MODE = 1 GOBACK END-IF
    CALL "bi_argc" USING BI-CALL one-n one-n ok
    IF ok = 0 GOBACK END-IF
    CALL "bi_arg" USING BI-CALL one-n v
    CALL "ob_push"
    CALL "ser_value" USING v
    CALL "ob_pop_string" USING BI-RESULT
    GOBACK.
END PROGRAM bi_serialize.
